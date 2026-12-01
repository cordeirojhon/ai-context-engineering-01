import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscaHibrida } from '../../busca/buscaHibrida.ts';
import { cosseno, escorePalavrasChave, termos } from '../../busca/escores.ts';
import type { ChunkBusca } from '../../busca/repositorioVetorial.ts';

test('termos: sem acento, sem stopwords e plural simples', () => {
    assert.deepEqual(termos('Qual é a carência para Consultas no plano?'), ['carencia', 'consulta']);
    assert.equal(escorePalavrasChave('prazo do reembolso', 'Prazo para solicitar o REEMBOLSO'), 1);
    assert.equal(escorePalavrasChave('qual para', 'qualquer texto'), 0);
});

test('cosseno', () => {
    assert.equal(cosseno([1, 0], [1, 0]), 1);
    assert.equal(cosseno([1, 0], [0, 1]), 0);
    assert.equal(cosseno([0, 0], [1, 1]), 0);
});

function chunk(id: number, vetor: number[], texto: string): ChunkBusca {
    return { id, fonte: `doc${id}.md`, secao: null, texto, embedding: new Float32Array(vetor) };
}

test('threshold filtra pelo cosseno; o híbrido só ordena; topK limita a injeção', () => {
    const pergunta = [1, 0];
    const chunks = [
        chunk(1, [0.75, 0.66], 'nada a ver'),               // cos ~0.75, sem palavras-chave
        chunk(2, [0.72, 0.69], 'prazo de reembolso'),       // cos ~0.72, todas as palavras-chave
        chunk(3, [0.6, 0.8], 'prazo de reembolso exato'),   // cos 0.6: abaixo do threshold mesmo com palavras-chave
        chunk(4, [0.9, 0.43], 'outro'),                     // cos ~0.9
    ];
    const r = buscaHibrida('prazo reembolso', pergunta, chunks, { threshold: 0.7, topK: 2, alpha: 0.7 });
    const porId = new Map(r.map(c => [c.chunkId, c]));

    assert.equal(porId.get(3)!.acimaDoThreshold, false, 'palavras-chave não resgatam trecho abaixo do threshold');
    assert.equal(porId.get(3)!.injetado, false);
    assert.deepEqual(r.filter(c => c.injetado).map(c => c.chunkId), [2, 4], 'ordenados pelo híbrido, limitados ao topK');
    assert.equal(porId.get(1)!.acimaDoThreshold, true);
    assert.equal(porId.get(1)!.injetado, false, 'acima do threshold, mas fora do topK');
    assert.deepEqual(r.map(c => c.chunkId).slice(-1), [3], 'abaixo do threshold vai para o fim da lista');
});

test('nenhum trecho acima do threshold: nada é injetado', () => {
    const r = buscaHibrida('x', [1, 0], [chunk(1, [0.5, 0.86], 'x')], { threshold: 0.7, topK: 4, alpha: 0.7 });
    assert.equal(r.filter(c => c.injetado).length, 0);
});
