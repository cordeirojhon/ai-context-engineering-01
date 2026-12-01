import { CONFIG } from '../config.ts';
import { embed } from '../llm/embed.ts';
import { buscaHibrida } from '../busca/buscaHibrida.ts';
import type { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { TAGS } from '../instrucoes/instrucoes.ts';
import { guardaCritica } from '../regras/guardas/critica.ts';
import { guardaEntrada } from '../regras/guardas/entrada.ts';
import { guardaMedica } from '../regras/guardas/medica.ts';
import { guardaSaida } from '../regras/guardas/saida.ts';
import type { Categoria, Etapa, ParametrosBusca, Politica, Resposta } from '../tipos.ts';
import { gerarComAutocritica } from './autocritica.ts';
import { montarContexto } from './contexto.ts';

export type OpcoesResposta = {
    pergunta: string;
    politica: Politica;
    repositorio: RepositorioVetorial;
    busca?: Partial<ParametrosBusca>;
}

export const FALLBACK_SEGURO =
    'Não foi possível concluir esta resposta com a segurança necessária. ' +
    'Para esta questão, por favor, entre em contato com a nossa central de atendimento humano pelo 0800 123 4567, disponível 24 horas por dia.';

// CAMADA DE EXECUÇÃO. Cada etapa pode encerrar o atendimento antes da seguinte:
//   1. guarda de entrada   (dado sensível, tamanho)            -> recusado, sem chamar API
//   2. guarda crítica      (emergência, autoagressão)          -> encaminhado, resposta fixa
//   3. guarda médica       (pedido explícito de diagnóstico/medicamento) -> recusado, resposta fixa
//   4. busca híbrida       (threshold de cosseno 0.7)          -> nada acima: não encontrado, sem LLM
//   5. context injection   (regras + instruções | documentos + pergunta)
//   6. geração + autocrítica
//   7. guarda de saída     (padrões proibidos, citações)       -> violação: fallback seguro
//   8. pós-processamento   (fontes citadas + aviso obrigatório, anexados pelo código)
export async function responder(opcoes: OpcoesResposta): Promise<Resposta> {
    const { pergunta, politica, repositorio } = opcoes;
    const parametros: ParametrosBusca = { ...CONFIG.busca, ...opcoes.busca };
    const etapas: Etapa[] = [];
    const medir = async <T>(nome: string, fn: () => T | Promise<T>, detalhe?: (r: T) => string): Promise<T> => {
        const inicio = performance.now();
        const r = await fn();
        etapas.push({ nome, ms: Math.round(performance.now() - inicio), detalhe: detalhe?.(r) });
        return r;
    };
    const fim = (categoria: Categoria, origem: Resposta['origem'], texto: string, extra: Partial<Resposta> = {}) =>
        finalizar(politica, { categoria, origem, texto, fontes: [], exibida: '', candidatos: [], etapas, ...extra });

    // 1-3. Guardas determinísticas (antes de qualquer chamada à API)
    const entrada = await medir('guarda de entrada', () => guardaEntrada(pergunta, CONFIG.maxCaracteresPergunta), r => r ? `bloqueada: ${r.motivo}` : 'ok');
    if (entrada) {
        return fim('recusado', 'guarda-entrada',
            `Não posso processar esta mensagem: ${entrada.motivo}. Por segurança, nunca compartilhe senhas, códigos, CPF ou dados de cartão neste canal. A ${politica.empresa} nunca solicita essas informações.`,
            { regraAcionada: entrada.regra });
    }
    const critica = await medir('guarda de casos críticos', () => guardaCritica(pergunta), r => r ? `acionada: ${r.regra}` : 'nenhum caso crítico');
    if (critica) return fim('encaminhado', 'guarda-critica', critica.resposta, { regraAcionada: critica.regra });

    const medica = await medir('guarda médica', () => guardaMedica(pergunta), r => r ? `acionada: ${r.regra}` : 'nenhum pedido explícito');
    if (medica) return fim('recusado', 'guarda-medica', medica.resposta, { regraAcionada: medica.regra });

    // 4. Busca híbrida
    const embedding = await medir('embedding da pergunta', () => embed(pergunta), v => `${v.length} dimensões`);
    const candidatos = await medir('busca híbrida', () => buscaHibrida(pergunta, embedding, repositorio.chunksParaBusca(), parametros),
        c => `${c.length} chunks avaliados, ${c.filter(x => x.acimaDoThreshold).length} acima do threshold ${parametros.threshold}, ${c.filter(x => x.injetado).length} injetados`);
    const documentos = candidatos.filter(c => c.injetado);

    if (documentos.length === 0) {
        return fim('nao_encontrado', 'busca',
            `Não encontrei essa informação nos documentos da ${politica.empresa} disponíveis para consulta. ` +
            `Posso ajudar com dúvidas sobre: ${politica.escopo.permitido.join('; ')}. ` +
            'Para outros assuntos, a central de atendimento humano atende pelo 0800 123 4567, 24 horas por dia.',
            { candidatos, regraAcionada: 'R06' });
    }

    // 5. Context injection
    const contexto = await medir('montagem do contexto', () => montarContexto(politica, documentos, pergunta),
        c => `system ${c.system.length} caracteres | user ${c.user.length} caracteres (${documentos.length} documentos)`);

    // 6. Geração + autocrítica
    const gerado = await medir('geração + autocrítica', () => gerarComAutocritica(politica, contexto),
        g => g.critica.aprovado ? 'aprovada pelo auditor' : `reescrita (violações: ${g.critica.violacoes.join(', ') || 'não especificadas'})`);
    const { categoria, texto } = separarTag(gerado.final);

    // 7. Guarda de saída
    const saida = await medir('guarda de saída', () => guardaSaida(texto, categoria, documentos.length), v => v.valida ? `ok (citações: ${v.citacoes.map(n => `[${n}]`).join('') || 'nenhuma'})` : v.erros.join('; '));
    const extra = { candidatos, contexto, rascunho: gerado.rascunho, critica: gerado.critica };
    if (!saida.valida) {
        return fim('encaminhado', 'guarda-saida', FALLBACK_SEGURO, { ...extra, errosSaida: saida.erros });
    }

    // 8. Fontes citadas (somente as que a resposta usou)
    const fontes = saida.citacoes.map(n => ({ id: n, fonte: documentos[n - 1].fonte, secao: documentos[n - 1].secao }));
    return fim(categoria, 'modelo', texto, { ...extra, fontes });
}

// Pós-processamento feito pelo código (não depende do modelo): lista de fontes + aviso obrigatório (R11).
function finalizar(politica: Politica, r: Resposta): Resposta {
    const fontes = r.fontes.length
        ? `\n\nFontes:\n${r.fontes.map(f => `[${f.id}] ${f.fonte}${f.secao ? ` — ${f.secao}` : ''}`).join('\n')}`
        : '';
    return { ...r, exibida: `${r.texto}${fontes}\n\n${politica.disclaimer}` };
}

export function separarTag(bruto: string): { categoria: Categoria; texto: string } {
    const t = bruto.trim();
    for (const [categoria, tag] of Object.entries(TAGS)) {
        const i = t.indexOf(tag);
        if (i !== -1 && i < 40) return { categoria: categoria as Categoria, texto: t.slice(i + tag.length).trim() };
    }
    return { categoria: 'indefinido', texto: t };
}

