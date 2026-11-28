import type { History } from '../types.ts';
import { estimateTokens } from "./estimateTokens.ts";
import { summarizeHistory } from "./summarizeHistory.ts";

const MAX_HISTORY_TOKENS = Number(process.env.MAX_HISTORY_TOKENS ?? 3000);

// Se o histórico passar do limite, a metade mais antiga vira um resumo.
export async function maybeCompress(messages: History[]): Promise<History[]> {
    if (estimateTokens(messages) < MAX_HISTORY_TOKENS) {
        return messages;
    }

    const half = Math.floor(messages.length / 2);
    const summary = await summarizeHistory(messages.slice(0, half));

    return [
        { role: "user", content: `Resumo das conversas anteriores:\n${summary}` },
        { role: "assistant", content: "[RESPONDIDO]\nEntendido, darei continuidade ao atendimento a partir deste ponto." },
        ...messages.slice(half),
    ];
}
