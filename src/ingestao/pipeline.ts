import { createHash } from 'node:crypto';
import { EMBEDDING_MODEL } from '../clients/openai.ts';
import { CONFIG, VERSAO_CHUNKING } from '../config.ts';
import { embedMany } from '../llm/embed.ts';
import type { Chunk, DocumentoLido, Formato } from '../tipos.ts';
import type { ChunkGravado, RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { dividirEmChunks } from './chunking.ts';
import { descobrirArquivos } from './descobrirArquivos.ts';
import { lerDocumento } from './lerDocumento.ts';
import { verificarQuarentena } from './quarentena.ts';

export type StatusArquivo = 'novo' | 'atualizado' | 'inalterado' | 'vazio';

export type RelatorioArquivo = {
    caminho: string;
    formato: Formato;
    titulo: string;
    status: StatusArquivo;
    chunks: { ordem: number; secao: string | null; caracteres: number; quarentena: string | null }[];
}

export type RelatorioIngestao = {
    diretorios: string[];
    arquivos: RelatorioArquivo[];
    ignorados: string[];
    removidos: string[];
    embeddingsGerados: number;
    ms: number;
}

export type OpcoesIngestao = {
    diretorios: string[];
    repositorio: RepositorioVetorial;
    recriar?: boolean;          // apaga a base e reprocessa tudo
    tamanhoChunk?: number;
    embedder?: (textos: string[]) => Promise<number[][]>;   // injetável nos testes (padrão: Gemini em lote)
}

// Pipeline de ingestão:
//   descobrir (.txt/.md, recursivo) -> ler e separar seções -> assinatura (pula o que não mudou)
//   -> chunking -> quarentena -> embeddings em lote -> gravar no SQLite (transação por documento)
//   -> remover da base os arquivos que não existem mais.
export async function ingerir(opcoes: OpcoesIngestao): Promise<RelatorioIngestao> {
    const inicio = Date.now();
    const { repositorio } = opcoes;
    const tamanho = opcoes.tamanhoChunk ?? CONFIG.tamanhoChunk;
    if (opcoes.recriar) repositorio.limpar();

    // 1. Descoberta
    const descobertas = opcoes.diretorios.map(d => descobrirArquivos(d, CONFIG.extensoes));
    const caminhos = [...new Set(descobertas.flatMap(d => d.arquivos))].sort();
    const ignorados = descobertas.flatMap(d => d.ignorados);
    const indexados = new Map(repositorio.documentos().map(d => [d.caminho, d]));

    // 2. Leitura, assinatura, chunking e quarentena
    const pendentes: { doc: DocumentoLido; assinatura: string; chunks: (Chunk & { quarentena: string | null })[] }[] = [];
    const arquivos: RelatorioArquivo[] = [];

    for (const caminho of caminhos) {
        const doc = lerDocumento(caminho);
        const assinatura = assinaturaDe(doc, tamanho);
        const anterior = indexados.get(caminho);

        if (doc.secoes.length === 0) {
            if (anterior) repositorio.removerDocumento(caminho);
            arquivos.push({ caminho, formato: doc.formato, titulo: doc.titulo, status: 'vazio', chunks: [] });
            continue;
        }
        if (anterior?.assinatura === assinatura) {
            arquivos.push({ caminho, formato: doc.formato, titulo: doc.titulo, status: 'inalterado', chunks: [] });
            continue;
        }

        const chunks = dividirEmChunks(doc, tamanho).map(c => {
            const q = verificarQuarentena(c.texto);
            return { ...c, quarentena: q.suspeito ? q.motivo : null };
        });
        pendentes.push({ doc, assinatura, chunks });
        arquivos.push({
            caminho, formato: doc.formato, titulo: doc.titulo,
            status: anterior ? 'atualizado' : 'novo',
            chunks: chunks.map(c => ({ ordem: c.ordem, secao: c.secao, caracteres: c.texto.length, quarentena: c.quarentena })),
        });
    }

    // 3. Embeddings em lote (de todos os documentos pendentes de uma vez; quarentena não recebe embedding)
    const textos = pendentes.flatMap(p => p.chunks.filter(c => !c.quarentena).map(c => c.texto));
    const vetores = textos.length
        ? await (opcoes.embedder ?? ((t: string[]) => embedMany(t, CONFIG.loteEmbeddings)))(textos)
        : [];
    const porTexto = new Map(textos.map((t, i) => [t, vetores[i]]));

    // 4. Gravação
    for (const p of pendentes) {
        const gravados: ChunkGravado[] = p.chunks.map(c => ({ ...c, embedding: c.quarentena ? null : porTexto.get(c.texto)! }));
        repositorio.gravarDocumento(p.doc, p.assinatura, gravados);
    }

    // 5. Remoção do que saiu das pastas
    const atuais = new Set(caminhos);
    const removidos = [...indexados.keys()].filter(c => !atuais.has(c));
    removidos.forEach(c => repositorio.removerDocumento(c));

    return { diretorios: opcoes.diretorios, arquivos, ignorados, removidos, embeddingsGerados: textos.length, ms: Date.now() - inicio };
}

// Verifica, sem chamar a API, se a base está em dia com os arquivos (usado ao abrir o modo de perguntas).
export function verificarDesatualizacao(diretorios: string[], repositorio: RepositorioVetorial): string[] {
    const indexados = new Map(repositorio.documentos().map(d => [d.caminho, d.assinatura]));
    const caminhos = new Set(diretorios.flatMap(d => descobrirArquivos(d, CONFIG.extensoes).arquivos));
    const avisos: string[] = [];
    for (const caminho of caminhos) {
        const doc = lerDocumento(caminho);
        if (doc.secoes.length === 0) continue;
        const atual = indexados.get(caminho);
        if (!atual) avisos.push(`novo arquivo não ingerido: ${caminho}`);
        else if (atual !== assinaturaDe(doc, CONFIG.tamanhoChunk)) avisos.push(`arquivo alterado desde a ingestão: ${caminho}`);
    }
    for (const caminho of indexados.keys()) {
        if (!caminhos.has(caminho)) avisos.push(`arquivo removido do disco, mas ainda na base: ${caminho}`);
    }
    return avisos;
}

// A assinatura muda quando o conteúdo, a forma de dividir ou o modelo de embedding mudam.
function assinaturaDe(doc: DocumentoLido, tamanho: number): string {
    return createHash('sha256').update([doc.hash, VERSAO_CHUNKING, tamanho, EMBEDDING_MODEL].join('|')).digest('hex').slice(0, 16);
}
