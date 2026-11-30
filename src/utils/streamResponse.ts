import { openai, CHAT_MODEL, TEMPERATURE } from "../clients/openai.ts";
import type { History } from '../types.ts';
import { comCacheTexto } from "../llm/cache.ts";
import { rateLimit } from "./rateLimit.ts";
import { withRetry } from "./withRetry.ts";

// Gera a resposta em stream. O callback onDelta permite ao chatbot decidir o que imprimir
// (ex.: esconder a tag de categoria que abre a resposta).
// No replay (LLM_MODE=replay) a resposta gravada é entregue de uma vez ao onDelta.
export async function streamResponse(
    history: History[],
    system = "Você é um assistente útil e prestativo",
    onDelta: (delta: string) => void = (delta) => process.stdout.write(delta),
) {
    const requisicao = {
        tipo: "chat",   // mesma chave do callModel: a resposta não depende de ser em stream
        model: CHAT_MODEL,
        temperature: TEMPERATURE,
        messages: [{ role: "system" as const, content: system }, ...history],
    };
    let entregue = false;
    const resposta = await comCacheTexto(requisicao, async () => {
        let fullResponse = "";
        const stream = await withRetry(async () => {
            await rateLimit();
            return openai().chat.completions.create({ ...requisicao, stream: true });
        });
        for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
                onDelta(delta);
                fullResponse += delta;
            }
        }
        entregue = true;
        return fullResponse;
    });
    if (!entregue) onDelta(resposta);
    return resposta;
}
