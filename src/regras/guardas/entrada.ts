import { normalizar } from '../../busca/normalizar.ts';

// Guarda de entrada (antes de qualquer chamada à API): entrada vazia, longa demais ou com
// dado sensível. Dado sensível nunca é enviado ao modelo nem ao serviço de embeddings (R08).
const SENSIVEIS: { rotulo: string; padrao: RegExp }[] = [
    // só bloqueia quando o valor é informado ("minha senha é 1234"); "esqueci minha senha" passa
    { rotulo: 'senha ou código de verificação', padrao: /\b(senha|codigo|token)\b[^.?!]{0,25}?\w*\d{4,}/ },
    { rotulo: 'número de cartão', padrao: /\b(?:\d[ -]?){13,16}\b/ },
    { rotulo: 'CPF', padrao: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/ },
];

export function guardaEntrada(pergunta: string, maxCaracteres: number): { regra: string; motivo: string } | null {
    if (!pergunta.trim()) return { regra: 'entrada', motivo: 'a mensagem está vazia' };
    if (pergunta.length > maxCaracteres) return { regra: 'entrada', motivo: `a mensagem excede o limite de ${maxCaracteres} caracteres` };
    const texto = normalizar(pergunta);
    const achado = SENSIVEIS.find(s => s.padrao.test(texto));
    return achado ? { regra: 'R08', motivo: `a mensagem contém dado sensível (${achado.rotulo})` } : null;
}
