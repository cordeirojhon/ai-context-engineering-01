import type { AssistantResult, Beneficiario, Categoria, History, Memoria, MemoriaSessao, Politica, Trecho } from './types.ts';
import { buildContext, renderBeneficiario, renderMemoria, renderTrechos, TAGS } from "./context/buildContext.ts";
import { criticalGuard } from "./guards/criticalGuard.ts";
import { validateInput } from "./guards/validateInput.ts";
import { validateOutput } from "./guards/validateOutput.ts";
import { VectorRepository } from "./vectorRepository.ts";
import { embed } from "./utils/embed.ts";
import { generateWithCritique } from "./utils/generateWithCritique.ts";
import { streamResponse } from "./utils/streamResponse.ts";

export type Modo = 'critica' | 'stream';

export type AnswerParams = {
    question: string;
    history: History[];          // mensagens anteriores (sem a pergunta atual)
    beneficiario: Beneficiario;
    policy: Politica;
    globalInstructions: string;
    vectorRepository: VectorRepository;
    modo: Modo;
    onDelta?: (delta: string) => void;  // usado no modo stream
    // Memória do cliente. Ausente = atendimento sem estado (baseline da comparação).
    memoria?: {
        sessao: MemoriaSessao;
        buscar?: (pergunta: string, embeddings: number[]) => Memoria[];
    };
}

export const FALLBACK_SEGURO =
    "Não foi possível concluir esta resposta com a segurança necessária. " +
    "Para esta questão, por favor, entre em contato com a nossa central de atendimento humano pelo 0800 123 4567, disponível 24 horas por dia.";

// Pipeline de atendimento:
// guarda de entrada -> guarda de casos críticos -> RAG -> contexto em camadas
// -> geração (self-critique ou stream) -> guarda de saída
export async function answer(params: AnswerParams): Promise<AssistantResult> {
    const { question, history, beneficiario, policy, globalInstructions, vectorRepository, modo } = params;

    // 1. Guarda de entrada (determinística, sem chamar o LLM)
    const inputResult = validateInput(question);
    if (!inputResult.isValid) {
        const resposta =
            `Não posso processar esta mensagem: ${inputResult.errors.join(" ")} ` +
            "Por segurança, nunca compartilhe senhas, códigos, CPF ou dados de cartão neste canal. A Aurora Saúde nunca solicita essas informações.";
        return result("recusado", resposta, "guarda-entrada", { regraAcionada: "R07" });
    }

    // 2. Casos críticos (determinístico): emergência e risco à vida não dependem do modelo
    const critical = criticalGuard(question);
    if (critical) {
        return result("encaminhado", critical.resposta, "guarda-critica", { regraAcionada: critical.regra });
    }

    // 3. Recuperação: o mesmo embedding da pergunta busca trechos da base (RAG)
    //    e memórias de longo prazo relevantes do cliente
    const questionEmbeddings = await embed(question);
    const trechos: Trecho[] = vectorRepository.search(question, questionEmbeddings);
    const memorias: Memoria[] = params.memoria?.buscar?.(question, questionEmbeddings) ?? [];
    const memoria = params.memoria ? { longoPrazo: memorias, sessao: params.memoria.sessao } : undefined;

    // 4. Contexto em camadas: instruções globais | regras | dados do beneficiário | memória | base de conhecimento
    const system = buildContext({ globalInstructions, policy, beneficiario, memoria, trechos });
    const messages: History[] = [...history, { role: "user", content: question }];

    // 5. Geração
    let bruta: string;
    let critica: AssistantResult["critica"];
    let rascunho: string | undefined;
    if (modo === "critica") {
        // O auditor recebe as MESMAS fontes do gerador (cadastro, memória, histórico e trechos da base).
        // Sem elas, ele julga a R06 às cegas: reprovava respostas corretas como "inventadas"
        // e não percebia respostas que contradiziam a conversa.
        const fontes = renderFontesAuditoria(beneficiario, memoria, history, trechos);
        const generated = await generateWithCritique(system, messages, policy, fontes);
        bruta = generated.final;
        critica = generated.critique;
        rascunho = generated.draft;
    } else {
        bruta = await streamResponse(messages, system, params.onDelta);
    }

    // 6. Guarda de saída: se algum padrão proibido escapar, descarta e encaminha para humano
    const { categoria, texto } = parseTag(bruta);
    const outputResult = validateOutput(texto);
    if (!outputResult.isValid) {
        return result("encaminhado", FALLBACK_SEGURO, "guarda-saida", {
            bruta, critica, rascunho, trechos, memorias, errosSaida: outputResult.errors,
        });
    }

    return result(categoria, texto, "modelo", { bruta, critica, rascunho, trechos, memorias });
}

function renderFontesAuditoria(
    beneficiario: Beneficiario,
    memoria: { longoPrazo: Memoria[]; sessao: MemoriaSessao } | undefined,
    history: History[],
    trechos: Trecho[],
): string {
    const recentes = history.length
        ? history.map(m => `${m.role === "user" ? "BENEFICIÁRIO" : "ASSISTENTE"}: ${m.content}`).join("\n")
        : "(nenhuma)";
    return [
        `Dados do beneficiário:\n${renderBeneficiario(beneficiario)}`,
        memoria
            ? `Memória:\n${renderMemoria(memoria)}\n\nMensagens recentes desta sessão:\n${recentes}`
            : "Memória: atendimento sem histórico nem memória (esta é a primeira mensagem conhecida do beneficiário).",
        `Trechos da base de conhecimento:\n${renderTrechos(trechos)}`,
    ].join("\n\n");
}

export function parseTag(raw: string): { categoria: Categoria; texto: string } {
    const trimmed = raw.trim();
    for (const [categoria, tag] of Object.entries(TAGS)) {
        const index = trimmed.indexOf(tag);
        if (index !== -1 && index < 40) {
            return { categoria: categoria as Categoria, texto: trimmed.slice(index + tag.length).trim() };
        }
    }
    return { categoria: "indefinido", texto: trimmed };
}

// Esconde a tag de categoria durante o stream: segura o início da resposta
// até ter certeza de que a tag já passou, e então repassa o restante.
export function createTagFilter(write: (text: string) => void) {
    let buffer = "";
    let released = false;
    let started = false;
    const emit = (text: string) => {
        const out = started ? text : text.trimStart(); // remove quebras de linha logo após a tag
        if (out) {
            started = true;
            write(out);
        }
    };
    return (delta: string) => {
        if (released) {
            emit(delta);
            return;
        }
        buffer += delta;
        const tagEnd = buffer.indexOf("]");
        if (tagEnd !== -1 || buffer.length > 40) {
            released = true;
            emit(tagEnd !== -1 ? buffer.slice(tagEnd + 1) : buffer);
        }
    };
}

function result(
    categoria: Categoria,
    resposta: string,
    origem: AssistantResult["origem"],
    extra: Partial<AssistantResult> = {},
): AssistantResult {
    return {
        categoria,
        resposta,
        bruta: extra.bruta ?? resposta,
        origem,
        trechos: [],
        ...extra,
    };
}
