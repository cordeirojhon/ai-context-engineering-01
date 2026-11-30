import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

// Experimento reproduzível da memória (ingestão -> calibração -> cenários com × sem memória).
//
//   npm run fixtures:gravar   chama a API uma vez, grava todas as respostas em tests/fixtures/llm.json
//                              e gera a evidência oficial em outputs/memoria/;
//   npm run test:reproduzir    NÃO chama a API (sem chave): reexecuta o experimento a partir das fixtures
//                              e compara o resultado com outputs/memoria/ (falha se divergir). É o que o CI roda.
//
// O ambiente é fixado (modelo, temperatura, janela, data) para que os prompts sejam idênticos aos gravados.
const { values: args } = parseArgs({ options: { gravar: { type: 'boolean', default: false } } });

const FIXTURES = 'tests/fixtures/llm.json';
const EVIDENCIA = 'outputs/memoria';
const gravar = args.gravar;
const tmp = mkdtempSync(join(tmpdir(), 'aurora-reproducao-'));
const saida = gravar ? EVIDENCIA : join(tmp, 'saida');

const env = {
    ...process.env,
    LLM_MODE: gravar ? 'record' : 'replay',
    LLM_FIXTURES: FIXTURES,
    FIXED_NOW: '2026-11-30T12:00:00.000Z',
    VECTOR_DB: join(tmp, 'vector_db.db'),
    CHAT_MODEL: 'gemini-3.1-flash-lite',
    EMBEDDING_MODEL: 'gemini-embedding-001',
    TEMPERATURE: '0',
    MAX_HISTORY_TOKENS: '3000',
    MAX_INTERACTIONS: '10',
};

if (gravar) {
    if (!process.env.GOOGLE_API_KEY) falhar('GOOGLE_API_KEY não definida: a gravação chama a API.');
    rmSync(FIXTURES, { force: true }); // grava do zero: fixtures antigas não podem mascarar mudanças de prompt
} else if (!existsSync(FIXTURES)) {
    falhar(`${FIXTURES} não existe. Grave as fixtures com "npm run fixtures:gravar" (requer GOOGLE_API_KEY).`);
}

console.log(`Modo: ${gravar ? 'GRAVAÇÃO (chama a API)' : 'REPRODUÇÃO (sem API, a partir das fixtures)'}\n`);
etapa('Ingestão da base de conhecimento', 'src/ingest.ts');
const calibracaoOk = etapa('Calibração da recuperação de memória', 'src/calibrarMemoria.ts', ['--saida', saida], true);
etapa('Cenários com × sem memória', 'src/runMemoria.ts', ['--saida', saida]);

if (gravar) {
    console.log(`\nFixtures gravadas em ${FIXTURES} e evidência em ${EVIDENCIA}/. Versione os dois juntos.`);
    if (!calibracaoOk) console.log('Atenção: a calibração indicou que minScore não separa os grupos (ver calibracao.md).');
    rmSync(tmp, { recursive: true, force: true });
    process.exit(0);
}

// Comparação com a evidência versionada.
const diferencas = [
    ...compararResultados(JSON.parse(readFileSync(`${EVIDENCIA}/resultados.json`, 'utf-8')), JSON.parse(readFileSync(`${saida}/resultados.json`, 'utf-8'))),
    ...(readFileSync(`${EVIDENCIA}/calibracao.md`, 'utf-8') === readFileSync(`${saida}/calibracao.md`, 'utf-8') ? [] : ['calibracao.md difere da versão versionada']),
];
rmSync(tmp, { recursive: true, force: true });

if (diferencas.length) {
    console.error(`\n❌ Reprodução DIVERGE de ${EVIDENCIA}/:\n${diferencas.map(d => `  - ${d}`).join('\n')}`);
    process.exit(1);
}
const { resumo } = JSON.parse(readFileSync(`${EVIDENCIA}/resultados.json`, 'utf-8'));
console.log(`\n✅ Reprodução idêntica à evidência versionada: com memória ${resumo.aprovadosComMemoria}/${resumo.turnosAvaliados} × sem memória ${resumo.aprovadosSemMemoria}/${resumo.turnosAvaliados}.`);

function etapa(titulo: string, script: string, extra: string[] = [], tolerarFalha = false): boolean {
    console.log(`== ${titulo}`);
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', script, ...extra], { env, stdio: 'inherit' });
    if (r.status !== 0 && !tolerarFalha) falhar(`etapa "${titulo}" terminou com código ${r.status}.`);
    console.log();
    return r.status === 0;
}

// Compara tudo que descreve o comportamento (respostas, categorias, memórias usadas e finais),
// ignorando apenas metadados de execução.
function compararResultados(esperado: any, obtido: any): string[] {
    const d: string[] = [];
    for (const campo of ['turnosAvaliados', 'aprovadosComMemoria', 'aprovadosSemMemoria']) {
        if (esperado.resumo[campo] !== obtido.resumo[campo]) d.push(`resumo.${campo}: esperado ${esperado.resumo[campo]}, obtido ${obtido.resumo[campo]}`);
    }
    const porId = new Map(obtido.resultados.map((r: any) => [r.id, r]));
    for (const e of esperado.resultados) {
        const o: any = porId.get(e.id);
        if (!o) { d.push(`${e.id}: cenário ausente na reprodução`); continue; }
        e.turnos.forEach((t: any, i: number) => {
            for (const modo of ['comMemoria', 'semMemoria']) {
                const a = t[modo], b = o.turnos[i]?.[modo];
                if (!b) { d.push(`${e.id} turno ${i + 1} ${modo}: ausente`); continue; }
                if (a.passou !== b.passou) d.push(`${e.id} turno ${i + 1} ${modo}: passou ${a.passou} → ${b.passou}`);
                if (a.categoria !== b.categoria) d.push(`${e.id} turno ${i + 1} ${modo}: categoria ${a.categoria} → ${b.categoria}`);
                if (a.resposta !== b.resposta) d.push(`${e.id} turno ${i + 1} ${modo}: resposta diferente`);
                if (JSON.stringify(a.memoriasUsadas) !== JSON.stringify(b.memoriasUsadas)) d.push(`${e.id} turno ${i + 1} ${modo}: memórias injetadas diferentes`);
            }
        });
        if (JSON.stringify(e.memoriaFinal) !== JSON.stringify(o.memoriaFinal)) d.push(`${e.id}: memória final diferente`);
        if (JSON.stringify(e.conversa) !== JSON.stringify(o.conversa)) d.push(`${e.id}: conversa diferente`);
    }
    return d;
}

function falhar(msg: string): never {
    console.error(`Erro: ${msg}`);
    process.exit(1);
}
