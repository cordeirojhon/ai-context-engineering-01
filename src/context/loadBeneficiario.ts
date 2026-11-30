import { readFileSync } from "node:fs";
import type { Beneficiario } from '../types.ts';
import { agora } from "../utils/clock.ts";

// CAMADA 3 — Dados do usuário: vêm de uma fonte de dados (aqui, um JSON que simula o cadastro).
export function loadBeneficiario(carteirinha: string, path = "data/beneficiarios.json"): Beneficiario {
    const beneficiarios = JSON.parse(readFileSync(path, "utf-8")) as Beneficiario[];
    const beneficiario = beneficiarios.find(b => b.carteirinha === carteirinha);

    if (!beneficiario) {
        const disponiveis = beneficiarios.map(b => b.carteirinha).join(", ");
        throw new Error(`Beneficiário ${carteirinha} não encontrado. Disponíveis: ${disponiveis}`);
    }

    return beneficiario;
}

// O cálculo de datas é feito no código, não pelo modelo: LLMs erram aritmética de datas.
export function diasDePlano(dataAdesao: string, hoje = agora()): number {
    const adesao = new Date(`${dataAdesao}T00:00:00`);
    return Math.floor((hoje.getTime() - adesao.getTime()) / 86_400_000);
}
