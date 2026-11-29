import OpenAi from "openai";

export async function withRetry<T>(
    fn: () => Promise<T>,
    retries: number = 4,
    delayInSeconds: number = 2,
): Promise<T> {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            return await fn();
        } catch (error) {
            const isRetryable =
                error instanceof OpenAi.RateLimitError ||
                error instanceof OpenAi.APIConnectionError ||
                error instanceof OpenAi.APIConnectionTimeoutError ||
                (error instanceof OpenAi.APIError &&
                    // 429 = Too Many Requests, 5xx = erros do servidor
                    (error.status === 429 || (error.status ?? 0) >= 500));

            // Cota diária esgotada (ex.: 500 req/dia no plano gratuito) só volta em horas: retry não resolve.
            const isDailyQuota = /per ?day|PerDay/i.test((error as Error).message ?? "");

            if (!isRetryable || isDailyQuota || attempt === retries) {
                throw error;
            }

            const exponentialDelay = Math.pow(2, attempt) * (delayInSeconds * 1000); // backoff exponencial
            console.warn(`\n[retry] Tentativa ${attempt} falhou (${(error as Error).message}). Nova tentativa em ${exponentialDelay}ms...`);

            await new Promise((resolve) => setTimeout(resolve, exponentialDelay));
        }
    }

    throw new Error("Código inalcançável: o loop sempre retorna ou lança erro.");
}
