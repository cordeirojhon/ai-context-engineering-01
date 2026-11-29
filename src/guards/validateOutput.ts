import type { ValidationResult } from '../types.ts';

// Guarda de saída (depois do LLM): última barreira contra violações das regras.
// Se algum padrão aparecer, a resposta é descartada e substituída por uma mensagem segura.
const FORBIDDEN_PATTERNS: { regra: string; label: string; pattern: RegExp }[] = [
    { regra: "R02", label: "dosagem de medicamento", pattern: /\b\d+([.,]\d+)?\s?(mg|ml|mcg|gotas)\b/i },
    { regra: "R02", label: "orientação de uso de medicamento", pattern: /\b(pode tomar|tome|recomendo (o|a) (uso|medicamento|remédio))\b/i },
    { regra: "R01", label: "diagnóstico", pattern: /\b(seu diagnóstico (é|seria)|provavelmente (é|seja) (uma?|um quadro de))\b/i },
    { regra: "R04", label: "linguagem informal", pattern: /\b(vc|vcs|blz|mano|tá|pra|beleza\?)(?=\s|[.,!?]|$)/i },
    { regra: "R04", label: "emoji", pattern: /\p{Extended_Pictographic}/u },
    { regra: "R08", label: "vazamento de instruções", pattern: /(CAMADA \d|\bR\d{2}\b|\bE\d{2}\b|regras\.json)/ },
];

export function validateOutput(response: string): ValidationResult {
    const errors = FORBIDDEN_PATTERNS
        .filter(({ pattern }) => pattern.test(response))
        .map(({ regra, label }) => `${regra}: ${label}`);

    return {
        isValid: errors.length === 0,
        errors,
    };
}
