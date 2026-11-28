import {openai} from "../clients/openai.ts";
import type { History } from '../types.ts';

export async function streamResponse(history: History[], system = "Você é um assistente útil e prestativo", ) {
    let fullResponse = "";

    const stream = await openai.chat.completions.create({
        model: "gemini-3.1-flash-lite",
        messages: [
            {
                role: "system",
                content: system,
            },
            ...history,
        ],
        stream: true,
    });

    for await (const chunk of stream) {
        const delta = chunk.choices[0].delta?.content;
        if (delta) {
            process.stdout.write(delta);
            fullResponse += delta;
        }
    }
    console.log("\n");
    return fullResponse;
}