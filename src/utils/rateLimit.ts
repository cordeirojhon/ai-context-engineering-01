// Rate limit no cliente: garante um intervalo mínimo entre chamadas à API,
// evitando estourar a cota de requisições por minuto (RPM) do plano gratuito do Gemini.
const RPM = Number(process.env.RATE_LIMIT_RPM ?? 15);
const minIntervalMs = Math.ceil(60_000 / RPM);

let nextSlot = 0;

export async function rateLimit(): Promise<void> {
    if (process.env.LLM_MODE === "replay") return; // sem chamadas à API, sem espera
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    nextSlot = Math.max(now, nextSlot) + minIntervalMs;

    if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
    }
}
