import type { AssistantResult, Beneficiario, History, MemoriaSessao, Politica } from './types.ts';
import { answer, type Modo } from './assistant.ts';
import { TAGS } from './context/buildContext.ts';
import { MessageRepository } from './messageRepository.ts';
import { VectorRepository } from './vectorRepository.ts';
import { MemoryRepository } from './memory/memoryRepository.ts';
import { consolidateSession, type ResultadoConsolidacao } from './memory/consolidateSession.ts';
import { referenciaAoPassado } from './memory/referenciaAoPassado.ts';
import { maybeCompress, toHistory } from './utils/maybeCompress.ts';

export type OpcoesSessao = {
    sessionId: string;
    beneficiario: Beneficiario;
    policy: Politica;
    globalInstructions: string;
    modo: Modo;
    usarMemoria: boolean;         // false = baseline sem estado (sem histórico e sem memória de longo prazo)
    vectorRepository: VectorRepository;
    messageRepository: MessageRepository;
    memoryRepository: MemoryRepository;
    limitesJanela?: { maxTokens: number; maxInteractions: number };   // padrão: MAX_HISTORY_TOKENS / MAX_INTERACTIONS
}

export type ResultadoTurno = AssistantResult & {
    protocolo?: string;
    comprimiu: boolean;           // a janela foi resumida antes deste turno
}

// Uma sessão de atendimento: junta memória de curto prazo (histórico da sessão, com janela e resumo),
// memória de longo prazo (fatos do cliente entre sessões) e o pipeline de atendimento.
// É o mesmo código usado pelo chatbot e pelo teste de memória.
export class AtendimentoSession {
    readonly opcoes: OpcoesSessao;

    constructor(opcoes: OpcoesSessao) {
        this.opcoes = opcoes;
        opcoes.messageRepository.openSession(opcoes.sessionId, opcoes.beneficiario.carteirinha);
    }

    get sessionId() {
        return this.opcoes.sessionId;
    }

    async turno(pergunta: string, onDelta?: (delta: string) => void): Promise<ResultadoTurno> {
        const { sessionId, beneficiario, messageRepository, memoryRepository, usarMemoria } = this.opcoes;

        const { history, sessao, comprimiu } = usarMemoria
            ? await this.memoriaCurtoPrazo()
            : { history: [] as History[], sessao: undefined, comprimiu: false };

        const result = await answer({
            question: pergunta,
            history,
            beneficiario,
            policy: this.opcoes.policy,
            globalInstructions: this.opcoes.globalInstructions,
            vectorRepository: this.opcoes.vectorRepository,
            modo: this.opcoes.modo,
            onDelta,
            memoria: usarMemoria
                ? {
                    sessao: sessao!,
                    buscar: (texto, embeddings) => memoryRepository.search(beneficiario.carteirinha, texto, embeddings, {
                        excluirSessao: sessionId,
                        referenciaPassado: referenciaAoPassado(texto),
                    }),
                }
                : undefined,
        });

        if (result.critica && result.rascunho !== undefined) {
            messageRepository.logCritique(sessionId, pergunta, result.critica, result.rascunho, result.bruta);
        }

        let protocolo: string | undefined;
        if (result.categoria === 'encaminhado') {
            protocolo = messageRepository.escalate(sessionId, beneficiario.carteirinha, result.regraAcionada ?? result.origem, pergunta);
        }

        // Mensagens bloqueadas pela guarda de entrada podem conter dados sensíveis: não são persistidas.
        if (result.origem !== 'guarda-entrada') {
            const tagged = result.origem === 'modelo' ? result.bruta : `${TAGS[result.categoria as keyof typeof TAGS]}\n${result.resposta}`;
            // O protocolo entra no histórico para que o assistente (e a memória) possam citá-lo depois.
            const conteudo = protocolo ? `${tagged}\n\nProtocolo de encaminhamento gerado: ${protocolo}` : tagged;
            messageRepository.save(sessionId, { role: 'user', content: pergunta }, result.origem);
            messageRepository.save(sessionId, { role: 'assistant', content: conteudo }, result.origem);
        }

        return { ...result, protocolo, comprimiu };
    }

    // Ao encerrar: as mensagens novas da sessão viram memória de longo prazo.
    async encerrar(): Promise<ResultadoConsolidacao | null> {
        if (!this.opcoes.usarMemoria) return null;
        return consolidateSession(this.sessionId, this.opcoes.beneficiario, this.opcoes.messageRepository, this.opcoes.memoryRepository);
    }

    private async memoriaCurtoPrazo(): Promise<{ history: History[]; sessao: MemoriaSessao; comprimiu: boolean }> {
        const { sessionId, messageRepository } = this.opcoes;
        const registro = messageRepository.getSession(sessionId)!;
        const janela = await maybeCompress(
            registro.resumo,
            registro.resumo_ate_id,
            messageRepository.loadSince(sessionId, registro.resumo_ate_id),
            this.opcoes.limitesJanela,
        );
        if (janela.comprimiu) {
            messageRepository.updateSummary(sessionId, janela.resumo, janela.resumoAteId);
        }

        return {
            history: janela.recentes.map(toHistory),
            sessao: { resumo: janela.resumo, perguntas: messageRepository.userQuestions(sessionId) },
            comprimiu: janela.comprimiu,
        };
    }
}

// Ao abrir o chat: consolida sessões anteriores do beneficiário que terminaram sem consolidar
// (ex.: o terminal foi fechado). Garante que nenhuma conversa fique fora da memória.
export async function consolidarPendentes(
    beneficiario: Beneficiario,
    messageRepository: MessageRepository,
    memoryRepository: MemoryRepository,
    exceto?: string,
): Promise<number> {
    let total = 0;
    for (const sessao of messageRepository.pendingConsolidation(beneficiario.carteirinha)) {
        if (sessao.session_id === exceto) continue;
        await consolidateSession(sessao.session_id, beneficiario, messageRepository, memoryRepository);
        total++;
    }
    return total;
}
