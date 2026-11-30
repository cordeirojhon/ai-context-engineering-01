import { openai, EMBEDDING_MODEL } from "../clients/openai.ts";
import { comCacheEmbedding } from "../llm/cache.ts";
import { rateLimit } from "./rateLimit.ts";
import { withRetry } from "./withRetry.ts";

export async function embed(input: string): Promise<number[]> {
    return comCacheEmbedding({ tipo: "embedding", model: EMBEDDING_MODEL, input }, () => withRetry(async () => {
        await rateLimit();
        const response = await openai().embeddings.create({
            model: EMBEDDING_MODEL,
            input,
        });
        return response.data[0].embedding;
    }));
}
