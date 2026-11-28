import * as readline from 'node:readline/promises';
import * as crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import type { AssistantResult } from './types.ts';
import { answer, createTagFilter, type Modo } from './assistant.ts';
import { TAGS } from './context/buildContext.ts';
import { DEFAULT_GLOBAL_INSTRUCTIONS } from './context/globalInstructions.ts';
import { loadBeneficiario } from './context/loadBeneficiario.ts';
import { loadPolicy } from './context/loadPolicy.ts';
import { ContextWindow } from './contextWindow.ts';
import { MessageRepository } from './messageRepository.ts';
import { VectorRepository } from './vectorRepository.ts';
import { maybeCompress } from './utils/maybeCompress.ts';

// Uso: npm run chat -- [--beneficiario 1001] [--sessao <id>] [--system "instruções globais"] [--stream]
const { values: args } = parseArgs({
    options: {
        beneficiario: { type: 'string', default: '1001' },
        sessao: { type: 'string' },
        system: { type: 'string' },
        stream: { type: 'boolean', default: false },
    },
});

const modo: Modo = args.stream ? 'stream' : 'critica';
const sessionId = args.sessao || crypto.randomUUID();
const beneficiario = loadBeneficiario(args.beneficiario!);
const policy = loadPolicy();
const globalInstructions = args.system || DEFAULT_GLOBAL_INSTRUCTIONS;

const vectorRepository = new VectorRepository();
const messageRepository = new MessageRepository();
const contextWindow = new ContextWindow();

messageRepository.load(sessionId).forEach(message => contextWindow.restore(message));

if (vectorRepository.count() === 0) {
    console.warn('Aviso: a base de conhecimento está vazia. Execute "npm run ingest" antes de conversar.\n');
}

console.log(`Aurora Saúde — assistente virtual | beneficiário: ${beneficiario.nome} (${beneficiario.plano}) | modo: ${modo}`);
if (args.system) {
    console.log('Instruções globais customizadas via --system (as regras de atendimento continuam valendo).');
}
console.log();

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
});

while (true) {
    let userPrompt: string;
    try {
        userPrompt = await rl.question('Você (digite sua pergunta ou "sair" para encerrar): ');
    } catch {
        // Ctrl+D ou fim da entrada (pipe): o readline fecha; encerra como se fosse "sair".
        console.log('\nEntrada encerrada. Até logo!');
        break;
    }

    if (userPrompt.toLowerCase() === 'sair') {
        console.log('Encerrando o chatbot. Até logo!');
        break;
    }

    const history = await maybeCompress(contextWindow.getMessages());

    process.stdout.write(
        modo === 'critica'
            ? '\nAssistente: Estou gerando e revisando a resposta, aguarde por favor...\n\n'
            : '\nAssistente: ',
    );

    let result: AssistantResult;
    try {
        result = await answer({
            question: userPrompt,
            history,
            beneficiario,
            policy,
            globalInstructions,
            vectorRepository,
            modo,
            onDelta: createTagFilter((text) => process.stdout.write(text)),
        });
    } catch (error) {
        // Error handler: após esgotar os retries, informa o usuário e mantém o chat vivo.
        console.error(`\n[erro] Não foi possível obter resposta do modelo: ${(error as Error).message}\n`);
        continue;
    }

    printResult(result);

    // Observabilidade: toda decisão da autocrítica fica registrada; reescritas também aparecem no terminal.
    if (result.critica && result.rascunho !== undefined) {
        messageRepository.logCritique(sessionId, userPrompt, result.critica, result.rascunho, result.bruta);
        if (!result.critica.aprovado) {
            console.log(`[autocrítica] Resposta reescrita | violações: ${result.critica.violacoes.join(', ') || 'não especificadas'} | motivo: ${result.critica.sugestao}\n`);
        }
    }

    // Mensagens bloqueadas pela guarda de entrada podem conter dados sensíveis: não são persistidas.
    if (result.origem !== 'guarda-entrada') {
        const tagged = result.origem === 'modelo' ? result.bruta : `${TAGS[result.categoria as keyof typeof TAGS]}\n${result.resposta}`;
        messageRepository.save(sessionId, contextWindow.addUserMessage(userPrompt));
        messageRepository.save(sessionId, contextWindow.addAssistantMessage(tagged));
    }

    if (result.categoria === 'encaminhado') {
        const protocolo = messageRepository.escalate(sessionId, beneficiario.carteirinha, result.regraAcionada ?? result.origem, userPrompt);
        console.log(`>> Atendimento encaminhado para a equipe humana. Protocolo: ${protocolo}\n`);
    }
}

console.log(`\nUtilize o identificador ${sessionId} (--sessao) para retomar esta conversa.`);
rl.close();

function printResult(result: AssistantResult) {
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
