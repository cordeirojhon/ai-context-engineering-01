import { openai, EMBEDDING_MODEL } from '../clients/openai.ts';
import { comCacheEmbedding, LLM_MODE } from './cache.ts';
import { rateLimitEmbeddings } from './rateLimit.ts';
import { withRetry } from './withRetry.ts';

// Memoização em processo: a mesma pergunta repetida (ex.: rodadas da validação) não gasta cota.
const memo = new Map<string, number[]>();

export async function embed(texto: string): Promise<number[]> {
    return (await embedMany([texto]))[0];
}

// Gera embeddings em lote: uma requisição HTTP para vários textos (menos latência e menos chamadas).
// Atenção: no plano gratuito a cota por minuto conta cada texto do lote, então o lote NÃO economiza cota;
// o rate limit cobra uma vaga por texto. O que economiza cota é a ingestão incremental (só o que mudou).
// Na gravação/reprodução (LLM_MODE) cada texto é uma fixture própria, independente do lote em que veio.
export async function embedMany(textos: string[], tamanhoLote = 50): Promise<number[][]> {
    const faltantes = [...new Set(textos.filter(t => !memo.has(t)))];

    if (LLM_MODE === 'live') {
        for (let i = 0; i < faltantes.length; i += tamanhoLote) {
            const lote = faltantes.slice(i, i + tamanhoLote);
            const vetores = await chamarApi(lote);
            lote.forEach((t, j) => memo.set(t, vetores[j]));
        }
    } else {
        for (const t of faltantes) {
            memo.set(t, await comCacheEmbedding({ tipo: 'embedding', model: EMBEDDING_MODEL, input: t }, async () => (await chamarApi([t]))[0]));
        }
    }
    return textos.map(t => memo.get(t)!);
}

async function chamarApi(lote: string[]): Promise<number[][]> {
    return withRetry(async () => {
        await rateLimitEmbeddings(lote.length);
        const response = await openai().embeddings.create({ model: EMBEDDING_MODEL, input: lote });
        return response.data.sort((a, b) => a.index - b.index).map(d => d.embedding);
    });
}
