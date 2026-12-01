import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// Gravação e reprodução das chamadas ao modelo (fixtures), para tornar os experimentos reproduzíveis
// sem chave de API e sem depender da variação do modelo:
//   LLM_MODE=live    (padrão) chama a API normalmente;
//   LLM_MODE=record  chama a API e grava cada resposta em LLM_FIXTURES;
//   LLM_MODE=replay  não chama a API: devolve a resposta gravada para a mesma requisição.
// A chave de cada fixture é o hash da requisição completa (tipo, modelo, temperatura, mensagens).
// Se o código mudar qualquer prompt, a requisição muda, a fixture não é encontrada e o replay
// falha de forma explícita, em vez de devolver uma resposta que não corresponde ao código atual.
export type LlmMode = "live" | "record" | "replay";

export const LLM_MODE: LlmMode = (() => {
    const modo = process.env.LLM_MODE ?? "live";
    if (modo !== "live" && modo !== "record" && modo !== "replay") {
        throw new Error(`LLM_MODE inválido: "${modo}" (use live, record ou replay).`);
    }
    return modo;
})();

const FIXTURES_PATH = process.env.LLM_FIXTURES ?? "tests/fixtures/llm.json";

type Entrada =
    | { tipo: "texto"; valor: string }
    | { tipo: "embedding"; valor: string };   // Float32Array em base64 (≈4x menor que JSON)

let fixtures: Record<string, Entrada> | null = null;

function carregar(): Record<string, Entrada> {
    if (fixtures) return fixtures;
    fixtures = existsSync(FIXTURES_PATH) ? JSON.parse(readFileSync(FIXTURES_PATH, "utf-8")) : {};
    return fixtures!;
}

function salvar() {
    mkdirSync(dirname(FIXTURES_PATH), { recursive: true });
    const ordenado = Object.fromEntries(Object.entries(carregar()).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(FIXTURES_PATH, JSON.stringify(ordenado, null, 1) + "\n");
}

// Variante da execução (ex.: "rodada 2" da validação). Entra só na chave das respostas de texto:
// a mesma requisição repetida em rodadas diferentes é gravada separadamente, então o replay
// reproduz cada rodada exatamente (inclusive quando o modelo variou entre elas).
let variante: string | null = null;

export function definirVariante(v: string | null) {
    variante = v;
}

export function chaveRequisicao(requisicao: unknown): string {
    return createHash("sha256").update(JSON.stringify(requisicao)).digest("hex").slice(0, 32);
}

export async function comCacheTexto(requisicao: unknown, live: () => Promise<string>): Promise<string> {
    if (LLM_MODE === "live") return live();
    const chave = chaveRequisicao(variante === null ? requisicao : { requisicao, variante });
    if (LLM_MODE === "replay") {
        const e = carregar()[chave];
        if (!e || e.tipo !== "texto") throw fixtureAusente(chave, requisicao);
        return e.valor;
    }
    const valor = await live();
    carregar()[chave] = { tipo: "texto", valor };
    salvar();
    return valor;
}

export async function comCacheEmbedding(requisicao: unknown, live: () => Promise<number[]>): Promise<number[]> {
    if (LLM_MODE === "live") return live();
    const chave = chaveRequisicao(requisicao);
    if (LLM_MODE === "replay") {
        const e = carregar()[chave];
        if (!e || e.tipo !== "embedding") throw fixtureAusente(chave, requisicao);
        return decodificar(e.valor);
    }
    const valor = codificar(await live());
    carregar()[chave] = { tipo: "embedding", valor };
    salvar();
    // Devolve o valor já decodificado: a execução gravada usa exatamente os mesmos números que o replay.
    return decodificar(valor);
}

function codificar(v: number[]): string {
    return Buffer.from(new Float32Array(v).buffer).toString("base64");
}

function decodificar(b64: string): number[] {
    const buf = Buffer.from(b64, "base64");
    return Array.from(new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4));
}

function fixtureAusente(chave: string, requisicao: unknown): Error {
    const resumo = JSON.stringify(requisicao).slice(0, 300);
    return new Error(
        `Fixture ausente em ${FIXTURES_PATH} (chave ${chave}). A requisição não corresponde a nenhuma gravação: ` +
        `o código ou os prompts mudaram desde a gravação? Grave de novo com "npm run validar:gravar". Requisição: ${resumo}...`,
    );
}
