import type { ValidationResult } from '../types.ts';
import { normalize } from "../utils/normalize.ts";

// Guarda de entrada (antes do LLM): bloqueia dados sensíveis e entradas inválidas.
// Dados sensíveis nunca devem ser enviados ao modelo (regra R07).
const SENSITIVE_PATTERNS: { label: string; pattern: RegExp }[] = [
    // só bloqueia quando o valor é informado ("minha senha é 1234"); "esqueci minha senha" é permitido
    { label: "senha ou código de verificação", pattern: /\b(senha|codigo|token)\b[^.?!]{0,25}?\w*\d{4,}/ },
    { label: "número de cartão de crédito", pattern: /\b(?:\d[ -]?){13,16}\b/ },
    { label: "CPF", pattern: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/ },
];

export function validateInput(input: string, maxLength = 1000): ValidationResult {
    const errors: string[] = [];

    if (!input || input.trim() === "") {
        errors.push("A mensagem não pode estar vazia.");
    }

    if (input.length > maxLength) {
        errors.push(`A mensagem excede o limite de ${maxLength} caracteres.`);
    }

    const normalized = normalize(input);
    for (const { label, pattern } of SENSITIVE_PATTERNS) {
        if (pattern.test(normalized)) {
            errors.push(`A mensagem contém dado sensível (${label}).`);
        }
    }

    return {
        isValid: errors.length === 0,
        errors,
    };
}
