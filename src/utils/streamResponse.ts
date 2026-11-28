import { openai, CHAT_MODEL, TEMPERATURE } from "../clients/openai.ts";
import type { History } from '../types.ts';
import { rateLimit } from "./rateLimit.ts";
import { withRetry } from "./withRetry.ts";

// Gera a resposta em stream. O callback onDelta permite ao chatbot decidir o que imprimir
// (ex.: esconder a tag de categoria que abre a resposta).
export async function streamResponse(
    history: History[],
    system = "Você é um assistente útil e prestativo",
    onDelta: (delta: string) => void = (delta) => process.stdout.write(delta),
) {
    let fullResponse = "";

    const stream = await withRetry(async () => {
        await rateLimit();
        return openai.chat.completions.create({
            model: CHAT_MODEL,
            temperature: TEMPERATURE,
            messages: [
                {
                    role: "system",
                    content: system,
                },
                ...history,
            ],
            stream: true,
        });
    });

    for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content;
        if (delta) {
            onDelta(delta);
            fullResponse += delta;
        }
    }
    return fullResponse;
}
