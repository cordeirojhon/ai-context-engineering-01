import { openai, CHAT_MODEL, TEMPERATURE } from "../clients/openai.ts";
import type { History } from '../types.ts';
import { rateLimit } from "./rateLimit.ts";
import { withRetry } from "./withRetry.ts";

// Chamada não-streaming ao modelo, já com rate limit e retry.
export async function callModel(system: string, messages: History[]): Promise<string> {
    return withRetry(async () => {
        await rateLimit();
        const response = await openai.chat.completions.create({
            model: CHAT_MODEL,
            temperature: TEMPERATURE,
            messages: [
                { role: "system", content: system },
                ...messages,
            ],
        });
        return response.choices[0].message?.content ?? "";
    });
}
