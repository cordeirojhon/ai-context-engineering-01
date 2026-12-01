import OpenAi from 'openai';

// Backoff exponencial para 429, 5xx e falhas de conexão.
export async function withRetry<T>(fn: () => Promise<T>, tentativas = 4, atrasoSegundos = 2): Promise<T> {
    for (let tentativa = 1; tentativa <= tentativas; tentativa++) {
        try {
            return await fn();
        } catch (error) {
            const repetivel =
                error instanceof OpenAi.RateLimitError ||
                error instanceof OpenAi.APIConnectionError ||
                error instanceof OpenAi.APIConnectionTimeoutError ||
                (error instanceof OpenAi.APIError && (error.status === 429 || (error.status ?? 0) >= 500));

            // Cota diária esgotada só volta em horas: repetir não resolve.
            const cotaDiaria = /per ?day|PerDay/i.test((error as Error).message ?? '');

            if (!repetivel || cotaDiaria || tentativa === tentativas) throw error;

            const atraso = Math.pow(2, tentativa) * atrasoSegundos * 1000;
            console.warn(`\n[retry] Tentativa ${tentativa} falhou (${(error as Error).message}). Nova tentativa em ${atraso}ms...`);
            await new Promise((resolve) => setTimeout(resolve, atraso));
        }
    }
    throw new Error('Código inalcançável: o laço sempre retorna ou lança erro.');
}
