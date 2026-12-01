import { openai, CHAT_MODEL, TEMPERATURE } from '../clients/openai.ts';
import { comCacheTexto } from './cache.ts';
import { rateLimitChat } from './rateLimit.ts';
import { withRetry } from './withRetry.ts';

export type Mensagem = { role: 'system' | 'user' | 'assistant'; content: string };

// Chamada ao modelo com rate limit, retry e gravação/reprodução (LLM_MODE).
export async function chamarModelo(mensagens: Mensagem[]): Promise<string> {
    const requisicao = { tipo: 'chat', model: CHAT_MODEL, temperature: TEMPERATURE, messages: mensagens };
    return comCacheTexto(requisicao, () => withRetry(async () => {
        await rateLimitChat();
        const response = await openai().chat.completions.create({
            model: requisicao.model,
            temperature: requisicao.temperature,
            messages: requisicao.messages,
        });
        return response.choices[0].message?.content ?? '';
    }));
}
