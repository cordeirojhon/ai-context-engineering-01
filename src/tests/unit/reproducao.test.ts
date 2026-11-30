import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateOutput } from '../../guards/validateOutput.ts';

const CACHE = new URL('../../llm/cache.ts', import.meta.url).href;

// Executa um trecho com o módulo de cache em um processo próprio (LLM_MODE é lido na carga do módulo).
function rodar(modo: string, fixtures: string, corpo: string) {
    const codigo = `import { comCacheTexto, comCacheEmbedding } from ${JSON.stringify(CACHE)};\n${corpo}`;
    return spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', codigo], {
        env: { ...process.env, LLM_MODE: modo, LLM_FIXTURES: fixtures },
        encoding: 'utf-8',
    });
}

test('gravação e reprodução devolvem exatamente a mesma resposta, sem chamar a API no replay', () => {
    const fixtures = join(mkdtempSync(join(tmpdir(), 'aurora-fx-')), 'llm.json');
    const gravado = rodar('record', fixtures, `
        const t = await comCacheTexto({ p: 'pergunta' }, async () => 'resposta gravada');
        const e = await comCacheEmbedding({ p: 'texto' }, async () => [0.1, 0.2, 0.3]);
        console.log(JSON.stringify({ t, e }));`);
    assert.equal(gravado.status, 0, gravado.stderr);

    const reproduzido = rodar('replay', fixtures, `
        const t = await comCacheTexto({ p: 'pergunta' }, async () => { throw new Error('chamou a API'); });
        const e = await comCacheEmbedding({ p: 'texto' }, async () => { throw new Error('chamou a API'); });
        console.log(JSON.stringify({ t, e }));`);
    assert.equal(reproduzido.status, 0, reproduzido.stderr);
    assert.equal(reproduzido.stdout, gravado.stdout);
});

test('replay falha explicitamente quando a requisição mudou (prompt diferente do gravado)', () => {
    const fixtures = join(mkdtempSync(join(tmpdir(), 'aurora-fx-')), 'llm.json');
    rodar('record', fixtures, `await comCacheTexto({ p: 'v1' }, async () => 'ok');`);
    const r = rodar('replay', fixtures, `await comCacheTexto({ p: 'v2' }, async () => 'nunca');`);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Fixture ausente/);
});

test('guarda de saída bloqueia vazamento de códigos de regra, inclusive R10', () => {
    assert.equal(validateOutput('Conforme a R10, não posso...').isValid, false);
    assert.equal(validateOutput('Conforme a política interna...').isValid, true);
});
