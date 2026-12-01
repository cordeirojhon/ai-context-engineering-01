// Rate limit no cliente: espaça as chamadas para não estourar a cota por minuto do plano gratuito do Gemini.
// Cada chamada "custa" vagas: o chat custa 1 por requisição; embeddings custam 1 POR TEXTO, porque
// a cota gratuita de embeddings conta cada conteúdo de um lote como uma requisição.
function criarLimitador(porMinuto: number) {
    const intervaloMs = Math.ceil(60_000 / porMinuto);
    let proximaVaga = 0;
    return async (custo = 1): Promise<void> => {
        if (process.env.LLM_MODE === 'replay') return; // sem chamadas à API, sem espera
        const agora = Date.now();
        const espera = Math.max(0, proximaVaga - agora);
        proximaVaga = Math.max(agora, proximaVaga) + custo * intervaloMs;
        if (espera > 0) await new Promise((resolve) => setTimeout(resolve, espera));
    };
}

export const rateLimitChat = criarLimitador(Number(process.env.RATE_LIMIT_RPM ?? 15));
export const rateLimitEmbeddings = criarLimitador(Number(process.env.EMBEDDING_RATE_LIMIT ?? 100));
