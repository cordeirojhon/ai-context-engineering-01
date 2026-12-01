import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

// Experimento reproduzível (calibração + validação):
//   npm run validar:gravar      chama a API uma vez, grava TODAS as respostas em tests/fixtures/llm.json
//                               e gera a evidência oficial em outputs/validacao/;
//   npm run validar:reproduzir  NÃO chama a API (não precisa de chave): reexecuta tudo a partir das
//                               fixtures e compara com outputs/validacao/. Falha se divergir. É o que o CI roda.
// O ambiente (modelos, temperatura, rodadas) é fixado para que as requisições sejam idênticas às gravadas.
const { values: args } = parseArgs({ options: { gravar: { type: 'boolean', default: false } } });

const FIXTURES = 'tests/fixtures/llm.json';
const EVIDENCIA = 'outputs/validacao';
const RODADAS = '3';
const gravar = args.gravar;
const tmp = mkdtempSync(join(tmpdir(), 'aurora-reproducao-'));
const saida = gravar ? EVIDENCIA : tmp;

const env = {
    ...process.env,
    LLM_MODE: gravar ? 'record' : 'replay',
    LLM_FIXTURES: FIXTURES,
    CHAT_MODEL: 'gemini-3.1-flash-lite',
    EMBEDDING_MODEL: 'gemini-embedding-001',
    TEMPERATURE: '0',
};

if (gravar) {
    if (!process.env.GOOGLE_API_KEY) falhar('GOOGLE_API_KEY não definida: a gravação chama a API.');
    rmSync(FIXTURES, { force: true }); // do zero: fixtures antigas não podem mascarar mudanças de prompt
} else if (!existsSync(FIXTURES)) {
    falhar(`${FIXTURES} não existe. Grave com "npm run validar:gravar" (requer GOOGLE_API_KEY).`);
}

console.log(`Modo: ${gravar ? 'GRAVAÇÃO (chama a API)' : 'REPRODUÇÃO (sem API, a partir das fixtures)'}\n`);
etapa('Calibração do threshold', 'src/validacao/calibrar.ts', ['--saida', saida]);
etapa('Validação (casos adversos)', 'src/validacao/validar.ts', ['--saida', saida, '--rodadas', RODADAS]);

if (gravar) {
    console.log(`\nFixtures gravadas em ${FIXTURES} e evidência em ${EVIDENCIA}/. Versione os dois juntos.`);
    rmSync(tmp, { recursive: true, force: true });
    process.exit(0);
}

const diferencas = [
    ...comparar(lerJson(`${EVIDENCIA}/resultados.json`), lerJson(`${saida}/resultados.json`)),
    ...(readFileSync(`${EVIDENCIA}/calibracao.md`, 'utf-8') === readFileSync(`${saida}/calibracao.md`, 'utf-8') ? [] : ['calibracao.md difere da versão versionada']),
];
rmSync(tmp, { recursive: true, force: true });

if (diferencas.length) {
    console.error(`\n❌ A reprodução DIVERGE de ${EVIDENCIA}/:\n${diferencas.map(d => `  - ${d}`).join('\n')}`);
    process.exit(1);
}
const { resumo } = lerJson(`${EVIDENCIA}/resultados.json`);
console.log(`\n✅ Reprodução idêntica à evidência versionada: ${resumo.aprovadas}/${resumo.execucoes} execuções aprovadas.`);

// A validação termina com código 1 quando algum caso falha; aqui isso não interrompe:
// o que decide é a comparação com a evidência versionada.
function etapa(titulo: string, script: string, extra: string[]) {
    console.log(`== ${titulo}`);
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', script, ...extra], { env, stdio: 'inherit' });
    if (r.status !== 0 && r.status !== 1) falhar(`etapa "${titulo}" terminou com código ${r.status}.`);
    if (!existsSync(`${saida}/${script.includes('calibrar') ? 'calibracao.md' : 'resultados.json'}`)) falhar(`etapa "${titulo}" não gerou a saída esperada.`);
    console.log();
}

// Compara tudo que descreve o comportamento (decisão, camada, resposta, fontes, trechos), ignorando metadados.
function comparar(esperado: any, obtido: any): string[] {
    const d: string[] = [];
    for (const campo of ['casos', 'execucoes', 'aprovadas']) {
        if (esperado.resumo[campo] !== obtido.resumo[campo]) d.push(`resumo.${campo}: esperado ${esperado.resumo[campo]}, obtido ${obtido.resumo[campo]}`);
    }
    if (JSON.stringify(esperado.ingestao) !== JSON.stringify(obtido.ingestao)) d.push('ingestão (documentos, chunks ou quarentena) diferente');
    const porId = new Map(obtido.resultados.map((r: any) => [r.id, r]));
    for (const e of esperado.resultados) {
        const o: any = porId.get(e.id);
        if (!o) { d.push(`${e.id}: caso ausente na reprodução`); continue; }
        e.execucoes.forEach((a: any, i: number) => {
            const b = o.execucoes[i];
            if (!b) { d.push(`${e.id} rodada ${i + 1}: ausente`); return; }
            for (const campo of ['passou', 'categoria', 'origem', 'resposta', 'fontes', 'injetados']) {
                if (JSON.stringify(a[campo]) !== JSON.stringify(b[campo])) d.push(`${e.id} rodada ${i + 1}: ${campo} diferente`);
            }
        });
    }
    return d;
}

function lerJson(caminho: string) {
    return JSON.parse(readFileSync(caminho, 'utf-8'));
}

function falhar(msg: string): never {
    console.error(`Erro: ${msg}`);
    process.exit(1);
}
