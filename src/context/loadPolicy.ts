import { readFileSync } from "node:fs";
import type { Politica } from '../types.ts';

// CAMADA 2 — Regras: carregadas de um arquivo versionado, fora do código.
export function loadPolicy(path = "policies/regras.json"): Politica {
    return JSON.parse(readFileSync(path, "utf-8")) as Politica;
}
