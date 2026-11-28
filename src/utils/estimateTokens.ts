import type { History } from '../types.ts';

// Estimativa aproximada: 1 token ≈ 3 caracteres em português.
export function estimateTokens(messages: History[]): number {
    const averageCharsPerToken = 3;
    return messages.reduce((total, message) => total + Math.ceil(message.content.length / averageCharsPerToken), 0);
}
