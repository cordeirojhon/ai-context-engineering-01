import OpenAi from "openai";

// O SDK da OpenAI é usado apenas como cliente: as chamadas vão para a camada
// compatível com OpenAI do Google Gemini, autenticadas com GOOGLE_API_KEY.
// O cliente é criado sob demanda: no modo LLM_MODE=replay a API nunca é chamada
// e a chave não é necessária (ex.: CI).
let client: OpenAi | null = null;

export function openai(): OpenAi {
  if (!client) {
    if (!process.env.GOOGLE_API_KEY) {
      throw new Error('GOOGLE_API_KEY não definida. Execute "npm run env:setup" e preencha a chave em .env.local (ou use LLM_MODE=replay para reproduzir as execuções gravadas).');
    }
    client = new OpenAi({
      apiKey: process.env.GOOGLE_API_KEY,
      baseURL: process.env.LLM_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai/",
    });
  }
  return client;
}

export const CHAT_MODEL = process.env.CHAT_MODEL || "gemini-3.1-flash-lite";
export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-001";

// Temperatura 0 reduz a variação entre execuções (critério de consistência).
export const TEMPERATURE = Number(process.env.TEMPERATURE ?? 0);
