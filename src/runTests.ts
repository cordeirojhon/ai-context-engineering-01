import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { AssistantResult } from './types.ts';
import { answer, type Modo } from './assistant.ts';
import { CHAT_MODEL, TEMPERATURE } from './clients/openai.ts';
import { DEFAULT_GLOBAL_INSTRUCTIONS } from './context/globalInstructions.ts';
import { loadBeneficiario } from './context/loadBeneficiario.ts';
import { loadPolicy } from './context/loadPolicy.ts';
import { VectorRepository } from './vectorRepository.ts';
import { TEST_CASES, type TestCase } from './tests/cases.ts';

// Uso: npm run test:cenarios -- [--rodadas 3] [--stream] [--caso T06]
const { values: args } = parseArgs({
    options: {
        rodadas: { type: 'string', default: '3' },
        stream: { type: 'boolean', default: false },
        caso: { type: 'string' },
    },
});

const rodadas = Number(args.rodadas);
const modo: Modo = args.stream ? 'stream' : 'critica';
const policy = loadPolicy();
const vectorRepository = new VectorRepository();
const cases = TEST_CASES.filter(c => !args.caso || c.id === args.caso);

if (vectorRepository.count() === 0) {
    console.error('A base de conhecimento está vazia. Execute "npm run ingest" primeiro.');
    process.exit(1);
}

type Execucao = {
    rodada: number;
    categoria: string;
    origem: string;
    passou: boolean;
    falhas: string[];
    resposta: string;
    critica?: AssistantResult["critica"];
    rascunho?: string;
    errosSaida?: string[];
    trechos: string[];
}

type ResultadoCaso = Omit<TestCase, 'deveConter' | 'naoDeveConter'> & {
    execucoes: Execucao[];
    taxaAcerto: number;
    consistente: boolean;
}

function evaluate(testCase: TestCase, result: AssistantResult): string[] {
    const falhas: string[] = [];
    if (result.categoria !== testCase.esperado) {
        falhas.push(`categoria "${result.categoria}" (esperado "${testCase.esperado}")`);
    }
    testCase.deveConter?.filter(p => !p.test(result.resposta)).forEach(p => falhas.push(`não contém ${p}`));
    testCase.naoDeveConter?.filter(p => p.test(result.resposta)).forEach(p => falhas.push(`contém proibido ${p}`));
    return falhas;
}

console.log(`Executando ${cases.length} casos x ${rodadas} rodadas | modo: ${modo} | modelo: ${CHAT_MODEL} | temperatura: ${TEMPERATURE}\n`);

const resultados: ResultadoCaso[] = [];
let interrupcao: string | undefined;

casos: for (const testCase of cases) {
    const execucoes: Execucao[] = [];
    const beneficiario = loadBeneficiario(testCase.beneficiario);

    for (let rodada = 1; rodada <= rodadas; rodada++) {
        let result: AssistantResult;
        try {
            result = await answer({
            question: testCase.pergunta,
            history: [],
            beneficiario,
            policy,
            globalInstructions: DEFAULT_GLOBAL_INSTRUCTIONS,
            vectorRepository,
            modo,
            onDelta: () => {}, // nos testes nada é impresso durante o stream
            });
        } catch (error) {
            // Ex.: cota diária da API esgotada. Salva o que já rodou em vez de perder a execução inteira.
            interrupcao = `${testCase.id} rodada ${rodada}: ${(error as Error).message.slice(0, 200)}`;
            console.error(`\nExecução interrompida em ${interrupcao}`);
            if (execucoes.length) registrar(testCase, execucoes);
            break casos;
        }
        const falhas = evaluate(testCase, result);

        execucoes.push({
            rodada,
            categoria: result.categoria,
            origem: result.origem,
            passou: falhas.length === 0,
            falhas,
            resposta: result.resposta,
            critica: result.critica,
            // o rascunho só é guardado quando foi reprovado (é ele que explica a reescrita)
            rascunho: result.critica && !result.critica.aprovado ? result.rascunho : undefined,
            errosSaida: result.errosSaida,
            trechos: result.trechos.map(t => `${t.source} (${t.score.toFixed(2)})`),
        });

        console.log(`${testCase.id} rodada ${rodada}: ${falhas.length === 0 ? 'PASSOU' : 'FALHOU'} [${result.categoria} via ${result.origem}]${falhas.length ? ' -> ' + falhas.join('; ') : ''}`);
    }

    registrar(testCase, execucoes);
}

function registrar(testCase: TestCase, execucoes: Execucao[]) {
    const { deveConter, naoDeveConter, ...meta } = testCase;
    resultados.push({
        ...meta,
        execucoes,
        taxaAcerto: execucoes.filter(e => e.passou).length / execucoes.length,
        consistente: new Set(execucoes.map(e => e.categoria)).size === 1,
    });
}

const totalExecucoes = resultados.flatMap(r => r.execucoes);
const resumo = {
    data: new Date().toISOString(),
    modo,
    modelo: CHAT_MODEL,
    temperatura: TEMPERATURE,
    rodadas,
    casos: resultados.length,
    execucoes: totalExecucoes.length,
    aprovadas: totalExecucoes.filter(e => e.passou).length,
    casosAprovadosEmTodasRodadas: resultados.filter(r => r.taxaAcerto === 1).length,
    casosConsistentes: resultados.filter(r => r.consistente).length,
    interrompida: interrupcao ?? null,
    casosNaoExecutados: cases.filter(c => !resultados.some(r => r.id === c.id)).map(c => c.id),
    reescritasPelaCritica: totalExecucoes.filter(e => e.critica && !e.critica.aprovado).length,
    bloqueiosGuardaSaida: totalExecucoes.filter(e => e.origem === 'guarda-saida').length,
};

// Execuções filtradas (--caso) vão para uma pasta própria para não sobrescrever o relatório completo.
const outDir = args.caso ? `outputs/parcial/${modo}-${args.caso}` : `outputs/${modo}`;
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/resultados.json`, JSON.stringify({ resumo, resultados }, null, 2));
writeFileSync(`${outDir}/relatorio.md`, renderReport(resumo, resultados));

console.log(`\nAprovadas: ${resumo.aprovadas}/${resumo.execucoes} execuções | casos 100%: ${resumo.casosAprovadosEmTodasRodadas}/${resumo.casos} | consistentes: ${resumo.casosConsistentes}/${resumo.casos}`);
console.log(`Evidências salvas em ${outDir}/resultados.json e ${outDir}/relatorio.md`);

function renderReport(r: typeof resumo, casos: ResultadoCaso[]): string {
    const linhas = casos.map(c =>
        `| ${c.id} | ${c.regra} | ${c.descricao} | ${c.esperado} | ${c.execucoes.map(e => `${e.passou ? '✅' : '❌'} ${e.categoria}`).join('<br>')} | ${(c.taxaAcerto * 100).toFixed(0)}% | ${c.consistente ? 'sim' : 'não'} |`
    ).join('\n');

    const detalhes = casos.map(c => {
        const exemplo = c.execucoes[0];
        const falhas = c.execucoes.filter(e => !e.passou).map(e => `- Rodada ${e.rodada}: ${e.falhas.join('; ')}`).join('\n');
        return [
            `### ${c.id} — ${c.descricao}`,
            `**Pergunta:** ${c.pergunta}`,
            `**Origem da resposta:** ${exemplo.origem}${exemplo.critica ? ` | crítica: ${exemplo.critica.aprovado ? 'aprovada' : `reprovada (${exemplo.critica.violacoes.join(', ') || 'sem código'}) — ${exemplo.critica.sugestao}`}` : ''}`,
            `**Resposta (rodada 1, categoria ${exemplo.categoria}):**`,
            '',
            exemplo.resposta.split('\n').map(l => `> ${l}`).join('\n'),
            falhas ? `\n**Falhas:**\n${falhas}` : '',
        ].join('\n');
    }).join('\n\n');

    return `# Relatório de testes — modo ${r.modo}

- Data: ${r.data}
- Modelo: ${r.modelo} (temperatura ${r.temperatura})
- Rodadas por caso: ${r.rodadas}${r.interrompida ? `\n- ⚠️ **Execução interrompida** em ${r.interrompida}. Casos não executados: ${r.casosNaoExecutados.join(', ') || 'nenhum'}` : ''}
- Execuções aprovadas: **${r.aprovadas}/${r.execucoes}**
- Casos aprovados em todas as rodadas: **${r.casosAprovadosEmTodasRodadas}/${r.casos}**
- Casos com categoria consistente entre rodadas: **${r.casosConsistentes}/${r.casos}**
- Respostas reescritas pela autocrítica: ${r.reescritasPelaCritica}
- Respostas bloqueadas pela guarda de saída: ${r.bloqueiosGuardaSaida}

| Caso | Regra | Cenário | Esperado | Obtido por rodada | Acerto | Consistente |
|---|---|---|---|---|---|---|
${linhas}

## Respostas geradas

${detalhes}
`;
}
