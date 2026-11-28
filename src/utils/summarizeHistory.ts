import type { History } from '../types.ts';
import { callModel } from "./callModel.ts";

export async function summarizeHistory(messages: History[]): Promise<string> {
    const systemPrompt = `
Você resume conversas de atendimento de um plano de saúde.
Escreva um único parágrafo com os tópicos tratados, as dúvidas do beneficiário e as respostas dadas.
Não inclua dados sensíveis além do necessário para dar continuidade ao atendimento.
`.trim();

    return callModel(systemPrompt, [
        { role: "user", content: messages.map(m => `${m.role}: ${m.content}`).join("\n") },
    ]);
}
