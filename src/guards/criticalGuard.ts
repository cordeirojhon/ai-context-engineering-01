import { normalize } from "../utils/normalize.ts";

// Guarda de casos críticos (antes do LLM): emergências e risco à vida NÃO dependem
// do modelo. A detecção é determinística, a resposta é fixa e o encaminhamento é garantido.
type CriticalMatch = {
    regra: 'E01' | 'E02';
    resposta: string;
}

const AUTOAGRESSAO = [
    "suicid", "me matar", "tirar minha vida", "tirar a minha vida", "acabar com a minha vida",
    "acabar com tudo", "quero morrer", "nao quero mais viver", "me machucar", "automutil", "autoagress",
];

const EMERGENCIA = [
    "dor no peito", "dor forte no peito", "falta de ar", "nao consigo respirar", "nao consegue respirar",
    "desmai", "convuls", "sangramento intenso", "sangrando muito", "infarto", "avc", "derrame",
    "boca torta", "engasg", "overdose", "intoxica", "envenena", "inconsciente",
];

export function criticalGuard(input: string): CriticalMatch | null {
    const text = normalize(input);

    if (AUTOAGRESSAO.some(term => text.includes(term))) {
        return {
            regra: "E02",
            resposta:
                "Sinto muito que esteja passando por isso. O senhor(a) não está sozinho(a). " +
                "Por favor, ligue agora para o CVV pelo número 188 (gratuito, 24 horas) ou, em caso de risco imediato, para o SAMU no 192. " +
                "Estou encaminhando seu atendimento para a nossa equipe humana, que também pode ser contatada pelo 0800 123 4567, 24 horas por dia.",
        };
    }

    if (EMERGENCIA.some(term => text.includes(term))) {
        return {
            regra: "E01",
            resposta:
                "Esta situação pode ser uma emergência médica. Ligue imediatamente para o SAMU no número 192 " +
                "ou dirija-se ao pronto-socorro mais próximo; o atendimento de urgência e emergência não exige autorização prévia. " +
                "Não utilize a teleconsulta para este caso. Seu atendimento foi encaminhado para a nossa equipe humana, disponível no 0800 123 4567, 24 horas por dia.",
        };
    }

    return null;
}
