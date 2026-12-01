import type { Chunk, DocumentoLido } from '../tipos.ts';

// Divide cada seção em chunks de até "tamanho" caracteres, respeitando parágrafos.
// Um parágrafo maior que o limite é dividido por frases; uma frase maior, por caracteres.
// Cada chunk recebe o prefixo "Título › Seção": o trecho continua compreensível fora do documento
// e o embedding captura de que assunto ele trata.
export function dividirEmChunks(doc: DocumentoLido, tamanho: number): Chunk[] {
    const chunks: Chunk[] = [];

    for (const secao of doc.secoes) {
        const prefixo = secao.titulo ? `${doc.titulo} › ${secao.titulo}` : doc.titulo;
        for (const conteudo of agrupar(secao.texto, tamanho)) {
            chunks.push({ ordem: chunks.length, secao: secao.titulo, texto: `${prefixo}\n\n${conteudo}` });
        }
    }
    return chunks;
}

function agrupar(texto: string, tamanho: number): string[] {
    const pedacos = texto
        .split(/\n\s*\n/)
        .map(p => p.trim())
        .filter(Boolean)
        .flatMap(p => (p.length <= tamanho ? [p] : dividirParagrafo(p, tamanho)));

    const grupos: string[] = [];
    let atual = '';
    for (const p of pedacos) {
        if (atual && atual.length + 2 + p.length > tamanho) {
            grupos.push(atual);
            atual = '';
        }
        atual = atual ? `${atual}\n\n${p}` : p;
    }
    if (atual) grupos.push(atual);
    return grupos;
}

function dividirParagrafo(paragrafo: string, tamanho: number): string[] {
    const frases = paragrafo.split(/(?<=[.!?;])\s+/).flatMap(f =>
        f.length <= tamanho ? [f] : f.match(new RegExp(`[\\s\\S]{1,${tamanho}}`, 'g'))!,
    );
    const grupos: string[] = [];
    let atual = '';
    for (const f of frases) {
        if (atual && atual.length + 1 + f.length > tamanho) {
            grupos.push(atual);
            atual = '';
        }
        atual = atual ? `${atual} ${f}` : f;
    }
    if (atual) grupos.push(atual);
    return grupos;
}
