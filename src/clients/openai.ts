import OpenAi from "openai";

if (!process.env.GOOGLE_API_KEY) {
  throw new Error('GOOGLE_API_KEY não definida. Execute "npm run env:setup" e preencha a chave em .env.local.');
}

// O SDK da OpenAI é usado apenas como cliente: as chamadas vão para a camada
// compatível com OpenAI do Google Gemini, autenticadas com GOOGLE_API_KEY.
export const openai = new OpenAi({
  apiKey: process.env.GOOGLE_API_KEY,
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
});

export const CHAT_MODEL = process.env.CHAT_MODEL || "gemini-3.1-flash-lite";
export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-001";

// Temperatura 0 reduz a variação entre execuções (critério de consistência).
export const TEMPERATURE = Number(process.env.TEMPERATURE ?? 0);
