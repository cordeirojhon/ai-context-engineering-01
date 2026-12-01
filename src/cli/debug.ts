import type { RelatorioIngestao } from '../ingestao/pipeline.ts';
import type { Candidato, ParametrosBusca, Resposta } from '../tipos.ts';

// Formatação do modo --debug. Fica separada das CLIs para ser reaproveitada nos exemplos gravados.

const cinza = (t: string) => (process.stdout.isTTY ? `\x1b[90m${t}\x1b[0m` : t);
const linha = (t = '') => console.log(cinza(`[debug] ${t}`));

export function debugIngestao(r: RelatorioIngestao) {
    linha(`diretórios: ${r.diretorios.join(', ')}`);
    for (const a of r.arquivos) {
        linha(`${a.caminho} (${a.formato}) "${a.titulo}" -> ${a.status}${a.chunks.length ? `, ${a.chunks.length} chunks` : ''}`);
        for (const c of a.chunks) {
            linha(`    #${c.ordem} ${c.secao ?? '(sem seção)'} — ${c.caracteres} caracteres${c.quarentena ? ` — QUARENTENA: ${c.quarentena}` : ''}`);
        }
    }
    if (r.ignorados.length) linha(`ignorados (extensão não suportada): ${r.ignorados.join(', ')}`);
}

export function debugResposta(r: Resposta, p: ParametrosBusca) {
    console.log();
    linha('─── etapas ───────────────────────────────────────────────');
    for (const e of r.etapas) linha(`${e.nome.padEnd(26)} ${String(e.ms).padStart(6)} ms  ${e.detalhe ?? ''}`);

    if (r.candidatos.length) {
        linha();
        linha(`─── busca híbrida | threshold (cosseno) >= ${p.threshold} | topK ${p.topK} | alpha ${p.alpha} ───`);
        linha(`${'#'.padStart(2)}  ${'cosseno'.padEnd(7)} ${'palavras'.padEnd(8)} ${'híbrido'.padEnd(7)}  status           fonte`);
        r.candidatos.slice(0, 8).forEach((c, i) => linha(formatarCandidato(i + 1, c)));
        if (r.candidatos.length > 8) linha(`    ... mais ${r.candidatos.length - 8} chunks abaixo`);
    }

    if (r.contexto) {
        linha();
        linha('─── contexto injetado (mensagem user: documentos + pergunta) ───');
        r.contexto.user.split('\n').forEach(l => linha(`  ${l}`));
    }
    if (r.critica) {
        linha();
        linha(`─── autocrítica: ${r.critica.aprovado ? 'APROVADA' : `REPROVADA (${r.critica.violacoes.join(', ') || 'sem código'})`} ${r.critica.sugestao ? `— ${r.critica.sugestao}` : ''}`);
        if (!r.critica.aprovado && r.rascunho) r.rascunho.split('\n').forEach(l => linha(`  rascunho> ${l}`));
    }
    if (r.errosSaida?.length) linha(`guarda de saída descartou a resposta: ${r.errosSaida.join('; ')}`);
    linha(`categoria: ${r.categoria} | origem: ${r.origem}${r.regraAcionada ? ` | regra: ${r.regraAcionada}` : ''}`);
    console.log();
}

function formatarCandidato(i: number, c: Candidato): string {
    const status = c.injetado ? 'INJETADO' : c.acimaDoThreshold ? 'fora do topK' : 'abaixo threshold';
    const fonte = `${c.fonte.replace(/^docs\/base-de-conhecimento\//, '')}${c.secao ? ` › ${c.secao}` : ''}`;
    return `${String(i).padStart(2)}  ${c.cosseno.toFixed(3).padEnd(7)} ${c.palavrasChave.toFixed(2).padEnd(8)} ${c.hibrido.toFixed(3).padEnd(7)}  ${status.padEnd(17)}${fonte}`;
}
