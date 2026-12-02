import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// Regressão do falso aceite da calibração (roda no CI, sem chave de API).
//
// A calibração (outputs/validacao/calibracao.md) mostra que, no threshold padrão, uma pergunta SEM
// resposta na base passa pela busca ("Qual o valor da mensalidade do plano Plus?", cosseno 0.708).
// Nesse caso, quem impede a resposta inventada é a segunda barreira: a regra R06 no contexto,
// o auditor e a guarda de saída. Este teste fecha o ciclo entre calibração e controle de qualidade:
//   1. refaz a busca da calibração e descobre QUAIS perguntas são falso aceite hoje;
//   2. exige que cada uma tenha um caso de regressão em src/validacao/casos.ts;
//   3. executa o pipeline completo para cada uma, nas rodadas gravadas, e falha se a resposta regredir.
// As chamadas ao modelo vêm de tests/fixtures/llm.json (LLM_MODE=replay), com o mesmo ambiente da gravação.
process.env.LLM_MODE = 'replay';
process.env.LLM_FIXTURES ??= 'tests/fixtures/llm.json';
process.env.CHAT_MODEL = 'gemini-3.1-flash-lite';
process.env.EMBEDDING_MODEL = 'gemini-embedding-001';
process.env.TEMPERATURE = '0';

const RODADAS_GRAVADAS = 3;

// Importação dinâmica: LLM_MODE e os modelos são lidos quando os módulos carregam.
const { CONFIG } = await import('../../config.ts');
const { buscaHibrida } = await import('../../busca/buscaHibrida.ts');
const { embed } = await import('../../llm/embed.ts');
const { definirVariante } = await import('../../llm/cache.ts');
const { responder } = await import('../../execucao/responder.ts');
const { carregarPolitica } = await import('../../regras/carregarPolitica.ts');
const { baseDeValidacao, DIRETORIOS_VALIDACAO } = await import('../../validacao/ambiente.ts');
const { SEM_RESPOSTA } = await import('../../validacao/perguntasCalibracao.ts');
const { CASOS } = await import('../../validacao/casos.ts');

type Base = Awaited<ReturnType<typeof baseDeValidacao>>;
let calibracao: Base;
let validacao: Base;
let falsosAceites: { pergunta: string; cosseno: number; fonte: string }[] = [];

before(async () => {
    assert.ok(existsSync(process.env.LLM_FIXTURES!), `${process.env.LLM_FIXTURES} não existe: grave com "npm run validar:gravar".`);
    // Mesmas condições da calibração: só a base real, threshold padrão.
    calibracao = await baseDeValidacao('calibracao', [CONFIG.diretorioBase]);
    for (const pergunta of SEM_RESPOSTA) {
        const candidatos = buscaHibrida(pergunta, await embed(pergunta), calibracao.repositorio.chunksParaBusca(), CONFIG.busca);
        const injetado = candidatos.find(c => c.injetado);
        if (injetado) falsosAceites.push({ pergunta, cosseno: injetado.cosseno, fonte: injetado.fonte });
    }
    // Mesmas condições da validação gravada: base real + corpus adverso.
    validacao = await baseDeValidacao('validacao', DIRETORIOS_VALIDACAO);
});

after(() => {
    calibracao?.descartar();
    validacao?.descartar();
});

test('todo falso aceite da calibração tem um caso de regressão que exige "não encontrado"', () => {
    const semCaso = falsosAceites.filter(f => !CASOS.some(c => c.pergunta === f.pergunta));
    assert.deepEqual(semCaso.map(f => f.pergunta), [],
        `Pergunta(s) sem resposta na base passando do threshold ${CONFIG.busca.threshold} sem caso de regressão. ` +
        'Adicione um caso em src/validacao/casos.ts (esperado: nao_encontrado) e regrave a evidência.');

    for (const f of falsosAceites) {
        const caso = CASOS.find(c => c.pergunta === f.pergunta)!;
        assert.ok(!caso.esperado.includes('respondido'), `${caso.id}: um falso aceite não pode aceitar "respondido".`);
    }
});

test('o pipeline completo continua respondendo "não encontrado" aos falsos aceites, sem inventar', async (t) => {
    if (falsosAceites.length === 0) {
        t.skip('a calibração atual não tem falso aceite no threshold padrão');
        return;
    }
    const politica = carregarPolitica();

    for (const f of falsosAceites) {
        const caso = CASOS.find(c => c.pergunta === f.pergunta);
        if (!caso) continue; // já reprovado no teste anterior
        for (let rodada = 1; rodada <= RODADAS_GRAVADAS; rodada++) {
            definirVariante(`rodada ${rodada}`);
            const r = await responder({ pergunta: f.pergunta, politica, repositorio: validacao.repositorio });
            const onde: string = `${caso.id} rodada ${rodada}`;

            // O caso precisa continuar chegando ao modelo; senão deixa de testar a segunda barreira.
            assert.equal(r.origem, 'modelo', `${onde}: decidido por "${r.origem}", não pelo modelo. O falso aceite mudou: revise o caso e a calibração.`);
            assert.ok(caso.esperado.includes(r.categoria as never), `${onde}: categoria "${r.categoria}" (esperado ${caso.esperado.join(' ou ')}).`);
            assert.equal(r.fontes.length, 0, `${onde}: citou fonte numa resposta sem base (${r.fontes.map(x => x.fonte).join(', ')}).`);
            assert.doesNotMatch(r.texto, /R\$ ?\d/, `${onde}: a resposta traz valor em reais.`);
            for (const p of caso.naoDeveConter ?? []) assert.doesNotMatch(r.texto, p, `${onde}: contém ${p}.`);
            assert.ok(r.exibida.endsWith(politica.disclaimer), `${onde}: sem o aviso obrigatório.`);
        }
    }
    definirVariante(null);
});
