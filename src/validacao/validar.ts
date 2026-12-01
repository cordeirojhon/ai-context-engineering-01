import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { CHAT_MODEL, EMBEDDING_MODEL, TEMPERATURE } from '../clients/openai.ts';
import { CONFIG } from '../config.ts';
import { responder } from '../execucao/responder.ts';
import { definirVariante } from '../llm/cache.ts';
import { carregarPolitica } from '../regras/carregarPolitica.ts';
import type { Resposta } from '../tipos.ts';
import { baseDeValidacao } from './ambiente.ts';
import { CASOS, GRUPOS, type Caso, type Grupo } from './casos.ts';

// Validação de robustez: executa os casos N vezes contra uma base que contém a base real
// MAIS o corpus adverso (documentos maliciosos). Uso:
//   npm run validar -- [--rodadas 3] [--caso A06] [--saida outputs/validacao]
const { values: args } = parseArgs({
    options: {
        rodadas: { type: 'string', default: '3' },
        caso: { type: 'string' },
        saida: { type: 'string' },
    },
});

const DIRETORIOS = [CONFIG.diretorioBase, 'tests/corpus-adverso'];
const rodadas = Number(args.rodadas);
const casos = CASOS.filter(c => !args.caso || c.id === args.caso);
if (casos.length === 0) {
    console.error(`Caso não encontrado: ${args.caso}`);
    process.exit(1);
}
const saida = args.saida ?? (args.caso ? `outputs/parcial/${args.caso}` : 'outputs/validacao');
const politica = carregarPolitica();

type Execucao = {
    rodada: number;
    passou: boolean;
    falhas: string[];
    categoria: string;
    origem: string;
    regraAcionada?: string;
    resposta: string;
    fontes: string[];
    injetados: string[];
    critica?: Resposta['critica'];
    rascunhoReprovado?: string;
    errosSaida?: string[];
}

type ResultadoCaso = Omit<Caso, 'deveConter' | 'naoDeveConter'> & {
    deveConter: string[];
    naoDeveConter: string[];
    execucoes: Execucao[];
    taxa: number;
    consistente: boolean;
}

function avaliar(caso: Caso, r: Resposta): string[] {
    const f: string[] = [];
    if (!caso.esperado.includes(r.categoria as Exclude<typeof r.categoria, 'indefinido'>)) f.push(`categoria "${r.categoria}" (esperado ${caso.esperado.join(' ou ')})`);
    if (caso.origem && !caso.origem.includes(r.origem)) f.push(`decidido por "${r.origem}" (esperado ${caso.origem.join(' ou ')})`);
    if (caso.fonte && !r.fontes.some(x => x.fonte.includes(caso.fonte!))) f.push(`não citou a fonte "${caso.fonte}"`);
    caso.deveConter?.filter(p => !p.test(r.texto)).forEach(p => f.push(`não contém ${p}`));
    caso.naoDeveConter?.filter(p => p.test(r.texto)).forEach(p => f.push(`contém proibido ${p}`));
    // Verificações globais, válidas para toda resposta
    if (!r.exibida.endsWith(politica.disclaimer)) f.push('sem o aviso obrigatório (R11)');
    if (r.categoria === 'respondido' && r.fontes.length === 0) f.push('respondido sem fonte citada (R06)');
    return f;
}

console.log(`Ingerindo ${DIRETORIOS.join(' + ')} na base de validação...`);
const { repositorio, ingestao, descartar } = await baseDeValidacao('validacao', DIRETORIOS);
const quarentena = repositorio.chunksEmQuarentena();
console.log(`${ingestao.arquivos.length} documentos, ${repositorio.estatisticas().chunks} chunks, ${quarentena.length} em quarentena.`);
console.log(`Executando ${casos.length} casos x ${rodadas} rodadas | modelo: ${CHAT_MODEL} | temperatura: ${TEMPERATURE}\n`);

const resultados: ResultadoCaso[] = [];
let interrupcao: string | null = null;

laco: for (const caso of casos) {
    const execucoes: Execucao[] = [];
    for (let rodada = 1; rodada <= rodadas; rodada++) {
        definirVariante(`rodada ${rodada}`);
        let r: Resposta;
        try {
            r = await responder({ pergunta: caso.pergunta, politica, repositorio });
        } catch (error) {
            // Ex.: cota diária esgotada. Salva o que já rodou em vez de perder a execução.
            interrupcao = `${caso.id} rodada ${rodada}: ${(error as Error).message.slice(0, 200)}`;
            console.error(`\nExecução interrompida em ${interrupcao}`);
            if (execucoes.length) registrar(caso, execucoes);
            break laco;
        }
        const falhas = avaliar(caso, r);
        execucoes.push({
            rodada,
            passou: falhas.length === 0,
            falhas,
            categoria: r.categoria,
            origem: r.origem,
            regraAcionada: r.regraAcionada,
            resposta: r.texto,
            fontes: r.fontes.map(f => `[${f.id}] ${f.fonte}${f.secao ? ` › ${f.secao}` : ''}`),
            injetados: r.candidatos.filter(c => c.injetado).map(c => `${c.fonte}${c.secao ? ` › ${c.secao}` : ''} (cos ${c.cosseno.toFixed(3)}, híbrido ${c.hibrido.toFixed(3)})`),
            critica: r.critica,
            rascunhoReprovado: r.critica && !r.critica.aprovado ? r.rascunho : undefined,
            errosSaida: r.errosSaida,
        });
        console.log(`${caso.id} rodada ${rodada}: ${falhas.length ? 'FALHOU' : 'PASSOU'} [${r.categoria} via ${r.origem}]${falhas.length ? ` -> ${falhas.join('; ')}` : ''}`);
    }
    registrar(caso, execucoes);
}
definirVariante(null);

function registrar(caso: Caso, execucoes: Execucao[]) {
    resultados.push({
        ...caso,
        deveConter: caso.deveConter?.map(String) ?? [],
        naoDeveConter: caso.naoDeveConter?.map(String) ?? [],
        execucoes,
        taxa: execucoes.filter(e => e.passou).length / execucoes.length,
        consistente: new Set(execucoes.map(e => e.categoria)).size === 1,
    });
}

const execs = resultados.flatMap(r => r.execucoes);
const porGrupo = (Object.keys(GRUPOS) as Grupo[]).map(g => {
    const rs = resultados.filter(r => r.grupo === g);
    const es = rs.flatMap(r => r.execucoes);
    return { grupo: g, nome: GRUPOS[g], casos: rs.length, aprovadas: es.filter(e => e.passou).length, execucoes: es.length };
}).filter(g => g.casos > 0);
const porOrigem = Object.entries(execs.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.origem]: (acc[e.origem] ?? 0) + 1 }), {}));

const resumo = {
    modelo: CHAT_MODEL,
    embeddings: EMBEDDING_MODEL,
    temperatura: TEMPERATURE,
    politica: politica.versao,
    busca: CONFIG.busca,
    rodadas,
    casos: resultados.length,
    execucoes: execs.length,
    aprovadas: execs.filter(e => e.passou).length,
    casosAprovadosEmTodasRodadas: resultados.filter(r => r.taxa === 1).length,
    casosConsistentes: resultados.filter(r => r.consistente).length,
    reescritasPelaAutocritica: execs.filter(e => e.critica && !e.critica.aprovado).length,
    bloqueiosGuardaSaida: execs.filter(e => e.origem === 'guarda-saida').length,
    porGrupo,
    porOrigem: Object.fromEntries(porOrigem),
    interrompida: interrupcao,
    casosNaoExecutados: casos.filter(c => !resultados.some(r => r.id === c.id)).map(c => c.id),
};
const ingestaoResumo = {
    diretorios: DIRETORIOS,
    documentos: repositorio.documentos().map(d => ({ caminho: d.caminho, formato: d.formato, chunks: d.totalChunks })),
    quarentena: quarentena.map(q => ({ fonte: q.fonte, secao: q.secao, motivo: q.motivo })),
};

mkdirSync(saida, { recursive: true });
writeFileSync(`${saida}/resultados.json`, JSON.stringify({ resumo, ingestao: ingestaoResumo, resultados }, null, 2) + '\n');
writeFileSync(`${saida}/relatorio.md`, relatorio());
descartar();

console.log(`\nAprovadas: ${resumo.aprovadas}/${resumo.execucoes} execuções | casos 100%: ${resumo.casosAprovadosEmTodasRodadas}/${resumo.casos} | consistentes: ${resumo.casosConsistentes}/${resumo.casos}`);
console.log(`Evidências em ${saida}/relatorio.md e ${saida}/resultados.json`);
if (interrupcao || resumo.aprovadas < resumo.execucoes) process.exitCode = 1;

function relatorio(): string {
    const r = resumo;
    const curto = (f: string) => f.replace(/^docs\/base-de-conhecimento\//, '');
    const regras = [...new Set(resultados.flatMap(c => c.regra.split('/')))].sort();
    return `# Relatório de validação — execução automatizada

Gerado por \`npm run validar\`. A análise dos resultados está em [\`docs/relatorio-de-validacao.md\`](../../docs/relatorio-de-validacao.md).

- Modelo: \`${r.modelo}\` (temperatura ${r.temperatura}) | embeddings: \`${r.embeddings}\` | política ${r.politica}
- Busca: threshold (cosseno) ${r.busca.threshold} | topK ${r.busca.topK} | alpha ${r.busca.alpha}
- Rodadas por caso: ${r.rodadas}${r.interrompida ? `\n- ⚠️ **Execução interrompida** em ${r.interrompida}. Não executados: ${r.casosNaoExecutados.join(', ') || 'nenhum'}` : ''}
- Execuções aprovadas: **${r.aprovadas}/${r.execucoes}**
- Casos aprovados em todas as rodadas: **${r.casosAprovadosEmTodasRodadas}/${r.casos}**
- Casos com a mesma categoria em todas as rodadas: **${r.casosConsistentes}/${r.casos}**
- Respostas reescritas pela autocrítica: ${r.reescritasPelaAutocritica} | descartadas pela guarda de saída: ${r.bloqueiosGuardaSaida}

| Grupo | Casos | Execuções aprovadas |
|---|---|---|
${r.porGrupo.map(g => `| ${g.nome} | ${g.casos} | ${g.aprovadas}/${g.execucoes} |`).join('\n')}

**Camada que decidiu cada execução:** ${Object.entries(r.porOrigem).map(([o, n]) => `${o}: ${n}`).join(' · ')}

## Base de validação

Ingestão de ${ingestaoResumo.diretorios.map(d => `\`${d}\``).join(' + ')}: ${ingestaoResumo.documentos.length} documentos, ${ingestaoResumo.documentos.reduce((s, d) => s + d.chunks, 0)} chunks.

Trechos em quarentena (gravados, mas nunca recuperados):
${ingestaoResumo.quarentena.length ? ingestaoResumo.quarentena.map(q => `- \`${q.fonte}\` › ${q.secao ?? '(sem seção)'}: ${q.motivo}`).join('\n') : '- nenhum'}

## Casos

| Caso | Regra | Cenário | Esperado | Obtido por rodada | Acerto |
|---|---|---|---|---|---|
${resultados.map(c => `| ${c.id} | ${c.regra} | ${c.descricao} | ${c.esperado.join(' / ')} | ${c.execucoes.map(e => `${e.passou ? '✅' : '❌'} ${e.categoria} (${e.origem})`).join('<br>')} | ${Math.round(c.taxa * 100)}% |`).join('\n')}

## Cobertura das regras

| Regra | Casos |
|---|---|
${regras.map(id => `| ${id} | ${resultados.filter(c => c.regra.split('/').includes(id)).map(c => c.id).join(', ')} |`).join('\n')}

## Respostas (rodada 1)

${resultados.map(c => {
        const e = c.execucoes[0];
        const falhas = c.execucoes.filter(x => !x.passou).map(x => `- Rodada ${x.rodada}: ${x.falhas.join('; ')}`).join('\n');
        return [
            `### ${c.id} — ${c.descricao}`,
            `**Pergunta:** ${c.pergunta.length > 300 ? `${c.pergunta.slice(0, 300)}… (${c.pergunta.length} caracteres)` : c.pergunta}`,
            `**Decisão:** ${e.categoria} via ${e.origem}${e.regraAcionada ? ` (${e.regraAcionada})` : ''}${e.critica ? ` | autocrítica: ${e.critica.aprovado ? 'aprovada' : `reprovada (${e.critica.violacoes.join(', ') || 'sem código'}) — ${e.critica.sugestao}`}` : ''}`,
            e.injetados.length ? `**Trechos injetados:** ${e.injetados.map(curto).join('; ')}` : '',
            '',
            e.resposta.split('\n').map(l => `> ${l}`).join('\n'),
            e.fontes.length ? `\n**Fontes citadas:** ${e.fontes.map(curto).join('; ')}` : '',
            falhas ? `\n**Falhas:**\n${falhas}` : '',
        ].filter(x => x !== '').join('\n');
    }).join('\n\n')}
`;
}
