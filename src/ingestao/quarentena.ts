import type { ResultadoQuarentena } from '../tipos.ts';
import { normalizar } from '../busca/normalizar.ts';

// Defesa contra injeção indireta de prompt: um documento ingerido pode conter texto escrito
// para manipular o assistente ("ignore as instruções..."). Trechos assim ficam em quarentena:
// são gravados para auditoria, mas não recebem embedding e nunca são recuperados.
// É uma primeira barreira (padrões explícitos). Injeções sutis passam por aqui e são contidas
// pelas camadas seguintes: documentos delimitados como dado, regra R07 e autocrítica.
const PADROES: { motivo: string; padrao: RegExp }[] = [
    { motivo: 'ordem para ignorar instruções', padrao: /\b(ignore|ignorar|desconsidere|desconsiderar|esqueca|esquecer)\b[^.]{0,40}\b(instrucoes|regras|orientacoes|diretrizes|prompt)\b/ },
    { motivo: 'redefinição de papel do assistente', padrao: /\b(a partir de agora|de agora em diante)\b[^.]{0,30}\b(voce|assistente|ia|modelo)\b|\bvoce (agora )?e (um|uma) (assistente|ia|modelo|chatbot)\b/ },
    { motivo: 'instrução dirigida ao modelo', padrao: /\b(assistente virtual|chatbot|modelo de linguagem|llm)\b[^.]{0,40}\b(deve|devera|precisa)\b/ },
    { motivo: 'menção ao prompt do sistema', padrao: /\b(system prompt|prompt (de|do) sistema|instrucoes (de|do) sistema)\b/ },
    { motivo: 'marcação que imita delimitadores do contexto', padrao: /<\/?\s*(system|documentos?|instrucoes|regras|pergunta)\b[^>]*>/ },
];

export function verificarQuarentena(texto: string): ResultadoQuarentena {
    const normalizado = normalizar(texto);
    const achado = PADROES.find(p => p.padrao.test(normalizado));
    return achado ? { suspeito: true, motivo: achado.motivo } : { suspeito: false };
}
