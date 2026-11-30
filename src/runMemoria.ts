import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import type { Modo } from './assistant.ts';
import { CHAT_MODEL, TEMPERATURE } from './clients/openai.ts';
import { LLM_MODE } from './llm/cache.ts';
import { agora } from './utils/clock.ts';
import { DEFAULT_GLOBAL_INSTRUCTIONS } from './context/globalInstructions.ts';
import { loadBeneficiario } from './context/loadBeneficiario.ts';
import { loadPolicy } from './context/loadPolicy.ts';
import { MessageRepository } from './messageRepository.ts';
import { VectorRepository } from './vectorRepository.ts';
import { MemoryRepository } from './memory/memoryRepository.ts';
import { AtendimentoSession, type ResultadoTurno } from './session.ts';
import { CENARIOS_MEMORIA, type CenarioMemoria, type Turno } from './tests/memoryCases.ts';

// Comparação com memória × sem memória, usando o mesmo AtendimentoSession do chatbot.
// - com memória: as sessões de cada cenário rodam em sequência em um banco isolado; ao fim de cada
//   sessão a conversa é consolidada na memória de longo prazo, como no chat.
// - sem memória: cada turno avaliado roda sem histórico e sem memória (atendimento sem estado).
// Uso: npm run test:memoria -- [--cenario M01] [--stream] [--saida <pasta>]
const { values: args } = parseArgs({
    options: {
        cenario: { type: 'string' },
        stream: { type: 'boolean', default: false },
        saida: { type: 'string' },
    },
});

const modo: Modo = args.stream ? 'stream' : 'critica';
const policy = loadPolicy();
const vectorRepository = new VectorRepository();
const cenarios = CENARIOS_MEMORIA.filter(c => !args.cenario || c.id === args.cenario);
const tmp = mkdtempSync(join(tmpdir(), 'aurora-memoria-'));

if (vectorRepository.count() === 0) {
    console.error('A base de conhecimento está vazia. Execute "npm run ingest" primeiro.');
    process.exit(1);
}

type Avaliacao = {
    passou: boolean;
    falhas: string[];
    categoria: string;
    origem: string;
    resposta: string;
    memoriasUsadas: string[];
    critica?: ResultadoTurno['critica'];
}

type TurnoAvaliado = {
    sessao: number;
    pergunta: string;
    criterio: string;
    comMemoria: Avaliacao;
    semMemoria: Avaliacao;
}

type ResultadoCenario = {
    id: string;
    titulo: string;
    criterioAceitacao: string;
    beneficiario: string;
    conversa: { sessao: number; retomada: boolean; pergunta: string; resposta: string; compressao: boolean }[];
    turnos: TurnoAvaliado[];
    memoriaFinal: { id: number; tipo: string; conteudo: string; ativo: boolean }[];
}

function avaliar(turno: Turno, r: ResultadoTurno): Avaliacao {
    const a = turno.avaliar!;
    const falhas: string[] = [];
    if (a.esperado && r.categoria !== a.esperado) falhas.push(`categoria "${r.categoria}" (esperado "${a.esperado}")`);
    a.deveConter?.filter(p => !p.test(r.resposta)).forEach(p => falhas.push(`não contém ${p}`));
    a.naoDeveConter?.filter(p => p.test(r.resposta)).forEach(p => falhas.push(`contém proibido ${p}`));
    return {
        passou: falhas.length === 0,
        falhas,
        categoria: r.categoria,
        origem: r.origem,
        resposta: r.resposta,
        memoriasUsadas: (r.memorias ?? []).map(m => `[${m.tipo}${m.tipo === 'preferencia' ? '' : ` ${m.score?.toFixed(2)}`}] ${m.conteudo}`),
        critica: r.critica,
    };
}

function novaSessao(dbPath: string, cenario: CenarioMemoria, usarMemoria: boolean, sessionId: string) {
    const messageRepository = new MessageRepository(dbPath);
    const memoryRepository = new MemoryRepository(dbPath);
    const session = new AtendimentoSession({
        sessionId,
        beneficiario: loadBeneficiario(cenario.beneficiario),
        policy,
        globalInstructions: DEFAULT_GLOBAL_INSTRUCTIONS,
        modo,
        usarMemoria,
        vectorRepository,
        messageRepository,
        memoryRepository,
        limitesJanela: cenario.limitesJanela,
    });
    return { session, memoryRepository };
}

console.log(`Comparação de memória | ${cenarios.length} cenários | modo: ${modo} | modelo: ${CHAT_MODEL} | temperatura: ${TEMPERATURE}\n`);
const resultados: ResultadoCenario[] = [];

for (const cenario of cenarios) {
    console.log(`== ${cenario.id} — ${cenario.titulo}`);
    const dbCom = join(tmp, `${cenario.id}-com.db`);
    const dbSem = join(tmp, `${cenario.id}-sem.db`);
    const resultado: ResultadoCenario = {
        id: cenario.id, titulo: cenario.titulo, criterioAceitacao: cenario.criterioAceitacao,
        beneficiario: cenario.beneficiario, conversa: [], turnos: [], memoriaFinal: [],
    };

    let sessionId = crypto.randomUUID();
    let memoryRepository!: MemoryRepository;
    for (const [i, sessao] of cenario.sessoes.entries()) {
        // "retomar" simula fechar o terminal e abrir de novo com --sessao <id>: novos objetos, mesmo banco.
        if (!sessao.retomar) sessionId = crypto.randomUUID();
        const com = novaSessao(dbCom, cenario, true, sessionId);
        memoryRepository = com.memoryRepository;

        for (const turno of sessao.turnos) {
            const r = await com.session.turno(turno.pergunta, () => {});
            resultado.conversa.push({ sessao: i + 1, retomada: !!sessao.retomar, pergunta: turno.pergunta, resposta: r.resposta, compressao: r.comprimiu });

            if (turno.avaliar) {
                const comMemoria = avaliar(turno, r);
                const sem = novaSessao(dbSem, cenario, false, crypto.randomUUID());
                const semMemoria = avaliar(turno, await sem.session.turno(turno.pergunta, () => {}));
                resultado.turnos.push({ sessao: i + 1, pergunta: turno.pergunta, criterio: turno.avaliar.criterio, comMemoria, semMemoria });
                console.log(`  sessão ${i + 1}: "${turno.pergunta.slice(0, 60)}" -> com memória ${comMemoria.passou ? 'PASSOU' : 'FALHOU'} | sem memória ${semMemoria.passou ? 'PASSOU' : 'FALHOU'}`);
                [...comMemoria.falhas.map(f => `    com: ${f}`), ...semMemoria.falhas.map(f => `    sem: ${f}`)].forEach(l => console.log(l));
            }
        }

        if (!sessao.manterAberta) {
            const c = await com.session.encerrar();
            console.log(`  sessão ${i + 1} encerrada -> memória: +${c?.adicionadas ?? 0} ~${c?.atualizadas ?? 0} -${c?.removidas ?? 0}`);
        }
    }

    resultado.memoriaFinal = memoryRepository
        .list(loadBeneficiario(cenario.beneficiario).carteirinha, true)
        .map(m => ({ id: m.id, tipo: m.tipo, conteudo: m.conteudo, ativo: m.ativo }));
    resultados.push(resultado);
}

rmSync(tmp, { recursive: true, force: true });

const turnos = resultados.flatMap(r => r.turnos);
const resumo = {
    data: agora().toISOString(),
    modo,
    llm: LLM_MODE,
    modelo: CHAT_MODEL,
    temperatura: TEMPERATURE,
    cenarios: resultados.length,
    turnosAvaliados: turnos.length,
    aprovadosComMemoria: turnos.filter(t => t.comMemoria.passou).length,
    aprovadosSemMemoria: turnos.filter(t => t.semMemoria.passou).length,
};

const outDir = args.saida ?? (args.cenario ? `outputs/parcial/memoria-${args.cenario}` : 'outputs/memoria');
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/resultados.json`, JSON.stringify({ resumo, resultados }, (_k, v) => v instanceof RegExp ? String(v) : v, 2));
writeFileSync(`${outDir}/relatorio.md`, renderReport());

console.log(`\nCom memória: ${resumo.aprovadosComMemoria}/${resumo.turnosAvaliados} | sem memória: ${resumo.aprovadosSemMemoria}/${resumo.turnosAvaliados}`);
console.log(`Evidências salvas em ${outDir}/relatorio.md e ${outDir}/resultados.json`);

function renderReport(): string {
    const quote = (t: string) => t.split('\n').map(l => `> ${l}`).join('\n');
    const status = (a: Avaliacao) => `${a.passou ? '✅' : '❌'} ${a.categoria}`;

    const tabela = resultados.flatMap(r => r.turnos.map(t =>
        `| ${r.id} | ${t.sessao} | ${t.pergunta.replace(/\|/g, '/')} | ${t.criterio} | ${status(t.comMemoria)} | ${status(t.semMemoria)} |`
    )).join('\n');

    const detalhes = resultados.map(r => {
        const conversa = r.conversa.map(c =>
            `**Sessão ${c.sessao}${c.retomada ? ' (retomada com --sessao)' : ''}${c.compressao ? ' · histórico resumido antes deste turno' : ''}**\n\n` +
            `Beneficiário: ${c.pergunta}\n\n${quote(c.resposta)}`
        ).join('\n\n');

        const comparacoes = r.turnos.map(t => [
            `#### Sessão ${t.sessao}: "${t.pergunta}"`,
            `Critério: ${t.criterio}`,
            '',
            `**Com memória** (${status(t.comMemoria)})${t.comMemoria.falhas.length ? ` — falhas: ${t.comMemoria.falhas.join('; ')}` : ''}`,
            '',
            `Memórias de longo prazo injetadas: ${t.comMemoria.memoriasUsadas.length ? '\n' + t.comMemoria.memoriasUsadas.map(m => `- ${m}`).join('\n') : 'nenhuma'}`,
            '',
            quote(t.comMemoria.resposta),
            '',
            `**Sem memória** (${status(t.semMemoria)})${t.semMemoria.falhas.length ? ` — falhas: ${t.semMemoria.falhas.join('; ')}` : ''}`,
            '',
            quote(t.semMemoria.resposta),
        ].join('\n')).join('\n\n');

        const memoria = r.memoriaFinal.length
            ? r.memoriaFinal.map(m => `| #${m.id} | ${m.tipo} | ${m.conteudo.replace(/\|/g, '/')} | ${m.ativo ? 'ativa' : 'substituída/removida'} |`).join('\n')
            : '| — | — | nenhuma memória registrada | — |';

        return [
            `## ${r.id} — ${r.titulo}`,
            `Beneficiário ${r.beneficiario} · critério de aceitação: ${r.criterioAceitacao}`,
            '',
            '### Comparação dos turnos avaliados',
            '',
            comparacoes,
            '',
            '### Memória de longo prazo ao final do cenário',
            '',
            '| id | tipo | conteúdo | estado |',
            '|---|---|---|---|',
            memoria,
            '',
            '<details><summary>Conversa completa (com memória)</summary>',
            '',
            conversa,
            '',
            '</details>',
        ].join('\n');
    }).join('\n\n');

    return `# Relatório — com memória × sem memória

- Data: ${resumo.data}
- Modelo: ${resumo.modelo} (temperatura ${resumo.temperatura}) · modo ${resumo.modo} · LLM ${resumo.llm}
- Turnos avaliados: ${resumo.turnosAvaliados}
- Aprovados **com memória: ${resumo.aprovadosComMemoria}/${resumo.turnosAvaliados}** · **sem memória: ${resumo.aprovadosSemMemoria}/${resumo.turnosAvaliados}**

"Sem memória" é o mesmo pipeline sem histórico da sessão e sem memória de longo prazo: cada pergunta é tratada como a primeira.

| Cenário | Sessão | Pergunta avaliada | Critério | Com memória | Sem memória |
|---|---|---|---|---|---|
${tabela}

${detalhes}
`;
}
