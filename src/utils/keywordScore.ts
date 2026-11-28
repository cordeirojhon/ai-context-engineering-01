import { normalize } from "./normalize.ts";

export function keywordScore(query: string, chunk: string, minTermLength = 3) {
    const terms = normalize(query)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > minTermLength);

    if (terms.length === 0) {
        return 0;
    }

    const normalizedChunk = normalize(chunk);
    const hits = terms.filter(t => normalizedChunk.includes(t));
    return hits.length / terms.length;
}
