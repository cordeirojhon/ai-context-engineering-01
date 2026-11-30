import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryRepository } from '../../memory/memoryRepository.ts';
import { MessageRepository } from '../../messageRepository.ts';
import { parseOperacoes } from '../../memory/consolidateSession.ts';
import { referenciaAoPassado } from '../../memory/referenciaAoPassado.ts';
import { PARAMETROS_MEMORIA } from '../../memory/parametros.ts';
import { renderMemoria } from '../../context/buildContext.ts';

const novoBanco = () => join(mkdtempSync(join(tmpdir(), 'aurora-unit-')), 'teste.db');

// Vetor unitário com cosseno controlado em relação a PERGUNTA = [1, 0]: cos(vetor(c), PERGUNTA) = c.
const PERGUNTA = [1, 0];
const vetor = (cosseno: number) => [cosseno, Math.sqrt(1 - cosseno ** 2)];

test('preferências entram sempre, mesmo sem similaridade com a pergunta', () => {
    const repo = new MemoryRepository(novoBanco());
    repo.add('1001', 'preferencia', 'Prefere ser chamada de Ana.', vetor(0.1), 's1');
    const r = repo.search('1001', 'qualquer', PERGUNTA);
    assert.deepEqual(r.map(m => m.conteudo), ['Prefere ser chamada de Ana.']);
});

test('fatos só entram com cosseno >= minScore', () => {
    const repo = new MemoryRepository(novoBanco());
    const { minScore } = PARAMETROS_MEMORIA;
    repo.add('1001', 'solicitacao', 'relevante', vetor(minScore + 0.01), 's1');
    repo.add('1001', 'solicitacao', 'irrelevante', vetor(minScore - 0.01), 's1');
    assert.deepEqual(repo.search('1001', 'x', PERGUNTA).map(m => m.conteudo), ['relevante']);
});

test('no máximo topK fatos, ordenados por relevância', () => {
    const repo = new MemoryRepository(novoBanco());
    [0.70, 0.95, 0.80, 0.90].forEach((c, i) => repo.add('1001', 'problema', `f${i}`, vetor(c), 's1'));
    const r = repo.search('1001', 'x', PERGUNTA);
    assert.equal(r.length, PARAMETROS_MEMORIA.topK);
    assert.deepEqual(r.map(m => m.conteudo), ['f1', 'f3', 'f2']);
});

test('referência ao passado traz os fatos mais recentes mesmo abaixo do limite', () => {
    const repo = new MemoryRepository(novoBanco());
    repo.add('1001', 'solicitacao', 'antigo', vetor(0.3), 's1');
    repo.add('1001', 'solicitacao', 'recente', vetor(0.3), 's2');
    assert.equal(repo.search('1001', 'x', PERGUNTA).length, 0);
    assert.deepEqual(repo.search('1001', 'x', PERGUNTA, { referenciaPassado: true }).map(m => m.conteudo), ['recente', 'antigo']);
});

test('memórias da sessão atual e de outros beneficiários não são recuperadas', () => {
    const repo = new MemoryRepository(novoBanco());
    repo.add('1001', 'solicitacao', 'desta sessão', vetor(0.99), 'atual');
    repo.add('1002', 'solicitacao', 'de outro cliente', vetor(0.99), 'outra');
    assert.equal(repo.search('1001', 'x', PERGUNTA, { excluirSessao: 'atual' }).length, 0);
});

test('atualizar desativa a versão antiga e mantém o histórico', () => {
    const repo = new MemoryRepository(novoBanco());
    const id = repo.add('1002', 'preferencia', 'Prefere "Maria".', vetor(0.5), 's1');
    repo.update('1002', id, 'Prefere "senhora Lima".', vetor(0.5), 's2');
    assert.deepEqual(repo.list('1002').map(m => m.conteudo), ['Prefere "senhora Lima".']);
    assert.equal(repo.list('1002', true).length, 2);
    assert.equal(repo.update('1001', id, 'outro dono', vetor(0.5), 's3'), null, 'não atualiza memória de outro beneficiário');
});

test('sessão pertence a um beneficiário: retomada por outro é recusada', () => {
    const repo = new MessageRepository(novoBanco());
    repo.openSession('s1', '1001');
    assert.throws(() => repo.openSession('s1', '1002'), /pertence a outro beneficiário/);
    assert.equal(repo.openSession('s1', '1001').carteirinha, '1001');
});

test('consolidação incremental: só mensagens novas ficam pendentes', () => {
    const repo = new MessageRepository(novoBanco());
    repo.openSession('s1', '1001');
    repo.save('s1', { role: 'user', content: 'oi' }, 'modelo');
    const ultima = repo.save('s1', { role: 'assistant', content: '[RESPONDIDO] olá' }, 'modelo');
    assert.equal(repo.pendingConsolidation('1001').length, 1);
    repo.markConsolidated('s1', ultima);
    assert.equal(repo.pendingConsolidation('1001').length, 0);
});

test('parse do extrator aceita só tipos válidos e ids existentes', () => {
    const ops = parseOperacoes(JSON.stringify({
        adicionar: [{ tipo: 'preferencia', conteudo: 'ok' }, { tipo: 'diagnostico', conteudo: 'inválido' }],
        atualizar: [{ id: 1, conteudo: 'ok' }, { id: 99, conteudo: 'id inexistente' }],
        remover: [1, 99],
    }), new Set([1]));
    assert.deepEqual(ops, { adicionar: [{ tipo: 'preferencia', conteudo: 'ok' }], atualizar: [{ id: 1, conteudo: 'ok' }], remover: [1] });
    assert.equal(parseOperacoes('não é json', new Set()), null, 'JSON inválido não grava nada');
});

test('detecção de referência ao passado', () => {
    for (const p of ['Quais documentos preciso para aquele meu pedido?', 'Sobre a contestação que eu abri', 'Tem novidade?', 'Já pagaram meu reembolso?']) {
        assert.ok(referenciaAoPassado(p), p);
    }
    for (const p of ['A teleconsulta funciona de madrugada?', 'Meu plano cobre fisioterapia?', 'Qual a situação do meu plano?', 'Como peço reembolso?']) {
        assert.ok(!referenciaAoPassado(p), p);
    }
});

test('camada de memória lista as perguntas da sessão em ordem e declara a primeira mensagem', () => {
    const vazia = renderMemoria({ longoPrazo: [], sessao: { resumo: '', perguntas: [] } });
    assert.match(vazia, /A mensagem atual é a primeira desta sessão/);
    const longa = renderMemoria({ longoPrazo: [], sessao: { resumo: 'resumo', perguntas: Array.from({ length: 12 }, (_, i) => `p${i + 1}`) } });
    assert.match(longa, /^1\. p1$/m, 'a primeira pergunta nunca é omitida');
    assert.match(longa, /perguntas intermediárias omitidas/);
    assert.match(longa, /^12\. p12$/m);
    assert.match(longa, /Resumo do início desta sessão/);
});
