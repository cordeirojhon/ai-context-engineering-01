import * as readline from 'node:readline/promises';
import * as crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import type { Modo } from './assistant.ts';
import { createTagFilter } from './assistant.ts';
import { DEFAULT_GLOBAL_INSTRUCTIONS } from './context/globalInstructions.ts';
import { loadBeneficiario } from './context/loadBeneficiario.ts';
import { loadPolicy } from './context/loadPolicy.ts';
import { MessageRepository } from './messageRepository.ts';
import { VectorRepository } from './vectorRepository.ts';
import { MemoryRepository } from './memory/memoryRepository.ts';
import { AtendimentoSession, consolidarPendentes, type ResultadoTurno } from './session.ts';

// Uso: npm run chat -- [--beneficiario 1001] [--sessao <id>] [--system "instruções globais"] [--stream] [--sem-memoria] [--ver-memoria]
const { values: args } = parseArgs({
    options: {
        beneficiario: { type: 'string', default: '1001' },
        sessao: { type: 'string' },
        system: { type: 'string' },
        stream: { type: 'boolean', default: false },
        'sem-memoria': { type: 'boolean', default: false },
        'ver-memoria': { type: 'boolean', default: false },
    },
});

const modo: Modo = args.stream ? 'stream' : 'critica';
const usarMemoria = !args['sem-memoria'];
const beneficiario = loadBeneficiario(args.beneficiario!);
const messageRepository = new MessageRepository();
const memoryRepository = new MemoryRepository();
const vectorRepository = new VectorRepository();

if (vectorRepository.count() === 0) {
    console.warn('Aviso: a base de conhecimento está vazia. Execute "npm run ingest" antes de conversar.\n');
}

let session: AtendimentoSession;
try {
    session = new AtendimentoSession({
        sessionId: args.sessao || crypto.randomUUID(),
        beneficiario,
        policy: loadPolicy(),
        globalInstructions: args.system || DEFAULT_GLOBAL_INSTRUCTIONS,
        modo,
        usarMemoria,
        vectorRepository,
        messageRepository,
        memoryRepository,
    });
} catch (error) {
    console.error(`Erro: ${(error as Error).message}`);
    process.exit(1);
}

console.log(`Aurora Saúde — assistente virtual | beneficiário: ${beneficiario.nome} (${beneficiario.plano}) | modo: ${modo} | memória: ${usarMemoria ? 'ativa' : 'desativada'}`);
if (args.system) {
    console.log('Instruções globais customizadas via --system (as regras de atendimento continuam valendo).');
}

if (usarMemoria) {
    try {
        const pendentes = await consolidarPendentes(beneficiario, messageRepository, memoryRepository, session.sessionId);
        if (pendentes) console.log(`[memória] ${pendentes} sessão(ões) anterior(es) consolidada(s) na memória de longo prazo.`);
    } catch (error) {
        console.warn(`[memória] Não foi possível consolidar sessões anteriores agora: ${(error as Error).message}`);
    }
    const retomadas = messageRepository.load(session.sessionId).length / 2;
    console.log(`[memória] ${memoryRepository.list(beneficiario.carteirinha).length} lembrança(s) registrada(s) para este beneficiário${retomadas ? ` | sessão retomada com ${retomadas} interação(ões)` : ''}.`);
}
console.log();

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
});
// Ctrl+C fecha a entrada em vez de matar o processo: assim a sessão ainda é consolidada na memória.
rl.on('SIGINT', () => rl.close());

while (true) {
    let userPrompt: string;
    try {
        userPrompt = await rl.question('Você (digite sua pergunta ou "sair" para encerrar): ');
    } catch {
        // Ctrl+C, Ctrl+D ou fim da entrada (pipe): encerra como se fosse "sair".
        console.log('\nEntrada encerrada. Até logo!');
        break;
    }

    if (userPrompt.trim().toLowerCase() === 'sair') {
        console.log('Encerrando o chatbot. Até logo!');
        break;
    }

    process.stdout.write(
        modo === 'critica'
            ? '\nAssistente: Estou gerando e revisando a resposta, aguarde por favor...\n\n'
            : '\nAssistente: ',
    );

    let result: ResultadoTurno;
    try {
        result = await session.turno(userPrompt, createTagFilter((text) => process.stdout.write(text)));
    } catch (error) {
        // Error handler: após esgotar os retries, informa o usuário e mantém o chat vivo.
        console.error(`\n[erro] Não foi possível obter resposta do modelo: ${(error as Error).message}\n`);
        continue;
    }

    printResult(result);

    // Observabilidade: compressão, memórias usadas e reescritas da autocrítica aparecem no terminal.
    if (result.comprimiu) {
        console.log('[memória] Histórico longo: as mensagens mais antigas foram resumidas e o resumo foi salvo na sessão.');
    }
    if (args['ver-memoria'] && result.memorias?.length) {
        console.log(`[memória] Usadas nesta resposta:\n${result.memorias.map(m => `  #${m.id} [${m.tipo}${m.score !== undefined ? ` ${m.score.toFixed(2)}` : ''}] ${m.conteudo}`).join('\n')}`);
    }
    if (result.critica && !result.critica.aprovado) {
        console.log(`[autocrítica] Resposta reescrita | violações: ${result.critica.violacoes.join(', ') || 'não especificadas'} | motivo: ${result.critica.sugestao}\n`);
    }
    if (result.protocolo) {
        console.log(`>> Atendimento encaminhado para a equipe humana. Protocolo: ${result.protocolo}\n`);
    }
}

rl.close();

if (usarMemoria) {
    try {
        const r = await session.encerrar();
        if (r && r.adicionadas + r.atualizadas + r.removidas > 0) {
            console.log(`[memória] Memória atualizada: ${r.adicionadas} nova(s), ${r.atualizadas} atualizada(s), ${r.removidas} removida(s).`);
        }
    } catch (error) {
        console.warn(`[memória] Não foi possível consolidar agora; será feito na próxima abertura (${(error as Error).message}).`);
    }
}

console.log(`\nUtilize o identificador ${session.sessionId} (--sessao) para retomar esta conversa.`);

function printResult(result: ResultadoTurno) {
    const streamed = modo === 'stream' && result.origem !== 'guarda-entrada' && result.origem !== 'guarda-critica';

    if (streamed && result.origem === 'guarda-saida') {
        console.log(`\n\n[guarda de saída] A resposta acima violou regras (${result.errosSaida?.join('; ')}) e foi descartada.`);
        console.log(`Assistente: ${result.resposta}\n`);
        return;
    }

    if (streamed) {
        console.log('\n');
        return;
    }

    if (result.origem === 'guarda-saida') {
        console.log(`[guarda de saída] Resposta descartada (${result.errosSaida?.join('; ')}).`);
    }
    console.log(`${result.resposta}\n`);
}
