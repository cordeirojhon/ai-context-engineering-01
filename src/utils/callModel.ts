import { openai, CHAT_MODEL, TEMPERATURE } from "../clients/openai.ts";
import type { History } from '../types.ts';
import { comCacheTexto } from "../llm/cache.ts";
import { rateLimit } from "./rateLimit.ts";
import { withRetry } from "./withRetry.ts";

// Chamada não-streaming ao modelo, já com rate limit, retry e gravação/reprodução (LLM_MODE).
export async function callModel(system: string, messages: History[]): Promise<string> {
    const requisicao = {
        tipo: "chat",
        model: CHAT_MODEL,
        temperature: TEMPERATURE,
        messages: [{ role: "system" as const, content: system }, ...messages],
    };
    return comCacheTexto(requisicao, () => withRetry(async () => {
        await rateLimit();
        const response = await openai().chat.completions.create({
            model: requisicao.model,
            temperature: requisicao.temperature,
            messages: requisicao.messages,
        });
        return response.choices[0].message?.content ?? "";
    }));
}
