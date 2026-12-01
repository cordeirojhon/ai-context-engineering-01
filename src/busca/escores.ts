import { normalizar } from './normalizar.ts';

export function cosseno(a: ArrayLike<number>, b: ArrayLike<number>): number {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

// Palavras que aparecem em quase toda pergunta e não ajudam a achar o trecho certo.
const STOPWORDS = new Set((
    'qual quais quando onde como porque quem para pela pelo pelas pelos com sem uma umas uns que ' +
    'meu minha meus minhas seu sua seus suas esse essa isso este esta isto aquele aquela tem tenho ' +
    'pode posso podem fazer faco sobre ate entre mais menos muito tambem ainda voce voces dos das nos nas ' +
    'por favor gostaria saber preciso queria quero existe eles elas ela ele aos ser sao esta estou ' +
    'plano aurora saude'  // presentes em praticamente todos os documentos: não discriminam
).split(' '));

export function termos(texto: string): string[] {
    return [...new Set(
        normalizar(texto)
            .split(/[^a-z0-9]+/)
            .filter(t => t.length >= 3 && !STOPWORDS.has(t))
            .map(t => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t)), // plural simples: consultas -> consulta
    )];
}

// Fração dos termos da pergunta que aparecem no trecho (0 a 1).
export function escorePalavrasChave(pergunta: string, trecho: string): number {
    const t = termos(pergunta);
    if (t.length === 0) return 0;
    const alvo = normalizar(trecho);
    return t.filter(termo => alvo.includes(termo)).length / t.length;
}

export function escoreHibrido(semantico: number, palavrasChave: number, alpha: number): number {
    return alpha * semantico + (1 - alpha) * palavrasChave;
}
