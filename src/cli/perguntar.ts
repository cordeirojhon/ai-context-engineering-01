import * as readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { CONFIG } from '../config.ts';
import { CHAT_MODEL, EMBEDDING_MODEL } from '../clients/openai.ts';
import { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { responder } from '../execucao/responder.ts';
import { verificarDesatualizacao } from '../ingestao/pipeline.ts';
import { carregarPolitica } from '../regras/carregarPolitica.ts';
import type { ParametrosBusca } from '../tipos.ts';
import { debugResposta } from './debug.ts';

// Uso:
//   npm run perguntar                                  modo interativo
//   npm run perguntar -- "Qual a carência para exames?" uma pergunta e sai
//   opções: --debug  --threshold 0.7  --top-k 4  --alpha 0.7
const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        debug: { type: 'boolean', default: false },
        threshold: { type: 'string' },
        'top-k': { type: 'string' },
        alpha: { type: 'string' },
    },
});

const busca: ParametrosBusca = {
    threshold: numero(args.threshold, CONFIG.busca.threshold, 0, 1, '--threshold'),
    topK: numero(args['top-k'], CONFIG.busca.topK, 1, 20, '--top-k'),
    alpha: numero(args.alpha, CONFIG.busca.alpha, 0, 1, '--alpha'),
};

const politica = carregarPolitica();
const repositorio = new RepositorioVetorial(CONFIG.db);
const estatisticas = repositorio.estatisticas();

if (estatisticas.chunks === 0) {
    console.error('A base vetorial está vazia. Execute "npm run ingest" antes de perguntar.');
    process.exit(1);
}
const avisos = verificarDesatualizacao([CONFIG.diretorioBase], repositorio);
if (avisos.length) console.warn(`Aviso: a base está desatualizada (rode "npm run ingest"):\n${avisos.map(a => `  - ${a}`).join('\n')}\n`);

if (args.debug) {
    console.log(`[debug] modelo: ${CHAT_MODEL} | embeddings: ${EMBEDDING_MODEL} | política ${politica.versao} | base: ${estatisticas.documentos} documentos, ${estatisticas.chunks} chunks (${estatisticas.emQuarentena} em quarentena)`);
}

const perguntaUnica = positionals.join(' ').trim();
if (perguntaUnica) {
    await atender(perguntaUnica);
} else {
    console.log(`Aurora Saúde — perguntas sobre os documentos da operadora${args.debug ? ' | modo debug' : ''}. Digite "sair" para encerrar.\n`);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => rl.close());
    while (true) {
        let pergunta: string;
        try {
            pergunta = await rl.question('Você: ');
        } catch {
            break; // Ctrl+C, Ctrl+D ou fim da entrada
        }
        if (pergunta.trim().toLowerCase() === 'sair') break;
        if (!pergunta.trim()) continue;
        await atender(pergunta);
    }
    rl.close();
    console.log('Até logo!');
}
repositorio.fechar();

async function atender(pergunta: string) {
    try {
        const r = await responder({ pergunta, politica, repositorio, busca });
        if (args.debug) debugResposta(r, busca);
        console.log(`\nAurora: ${r.exibida}\n`);
    } catch (error) {
        // Após esgotar os retries, informa e mantém o modo interativo vivo.
        console.error(`\n[erro] Não foi possível obter a resposta: ${(error as Error).message}\n`);
        process.exitCode = 1;
    }
}

function numero(valor: string | undefined, padrao: number, min: number, max: number, nome: string): number {
    if (valor === undefined) return padrao;
    const n = Number(valor);
    if (!Number.isFinite(n) || n < min || n > max) {
        console.error(`${nome} deve ser um número entre ${min} e ${max} (recebido "${valor}").`);
        process.exit(1);
    }
    return n;
}
