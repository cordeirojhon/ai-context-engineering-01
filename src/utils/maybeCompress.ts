import type { History, MensagemPersistida } from '../types.ts';
import { estimateTokens } from "./estimateTokens.ts";
import { summarizeHistory } from "./summarizeHistory.ts";

export const MAX_HISTORY_TOKENS = Number(process.env.MAX_HISTORY_TOKENS ?? 3000);
export const MAX_INTERACTIONS = Number(process.env.MAX_INTERACTIONS ?? 10);

export type JanelaComprimida = {
    resumo: string;
    resumoAteId: number;
    recentes: MensagemPersistida[];
    comprimiu: boolean;
}

// Janela deslizante + compressão por resumo ("stitch context"):
// - mantém as interações mais recentes como mensagens completas;
// - quando a janela passa do limite de interações OU de tokens, a metade mais antiga
//   é incorporada ao resumo (incremental) e sai da janela.
// O resumo e o ponto de corte são persistidos pela sessão, então não são recalculados a cada turno
// e sobrevivem à retomada com --sessao.
export async function maybeCompress(
    resumo: string,
    resumoAteId: number,
    recentes: MensagemPersistida[],
    limites: { maxTokens: number; maxInteractions: number } = { maxTokens: MAX_HISTORY_TOKENS, maxInteractions: MAX_INTERACTIONS },
    resumir: (mensagens: History[], resumoAnterior: string) => Promise<string> = summarizeHistory,
): Promise<JanelaComprimida> {
    const excedeu = recentes.length > limites.maxInteractions * 2 || estimateTokens(recentes) > limites.maxTokens;
    if (!excedeu || recentes.length < 4) {
        return { resumo, resumoAteId, recentes, comprimiu: false };
    }

    // Corta em um número par de mensagens para não separar pergunta e resposta.
    let corte = Math.floor(recentes.length / 2);
    if (corte % 2 !== 0) corte++;
    const antigas = recentes.slice(0, corte);

    return {
        resumo: await resumir(antigas.map(toHistory), resumo),
        resumoAteId: antigas.at(-1)!.id,
        recentes: recentes.slice(corte),
        comprimiu: true,
    };
}

export function toHistory({ role, content }: History): History {
    return { role, content };
}
