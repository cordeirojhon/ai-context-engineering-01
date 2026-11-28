import type { CritiqueResult, History, Politica } from '../types.ts';
import { renderPolicy } from "../context/buildContext.ts";
import { callModel } from "./callModel.ts";

// Self-critique em 3 passos:
// 1. gera um rascunho com o contexto completo;
// 2. um "auditor" confere o rascunho contra as regras e devolve JSON;
// 3. se reprovado, o rascunho é reescrito corrigindo as violações apontadas.
export async function generateWithCritique(
    system: string,
    messages: History[],
    policy: Politica,
): Promise<{ draft: string; final: string; critique: CritiqueResult }> {
    // Passo 1: rascunho
    const draft = await callModel(system, messages);

    // Passo 2: crítica orientada pela política
    const question = messages.filter(m => m.role === "user").at(-1)?.content ?? "";
    const critique = parseCritique(await callModel(
        `
Você é um auditor de conformidade de um atendimento de plano de saúde.
Verifique se a RESPOSTA viola alguma das regras abaixo, considerando a PERGUNTA do beneficiário.

${renderPolicy(policy)}

Verifique também:
- se a primeira linha é exatamente uma das tags [RESPONDIDO], [RECUSADO] ou [ENCAMINHADO] e se a tag é coerente com a resposta;
- se, havendo gatilho de encaminhamento (E01 a E05), a tag usada foi [ENCAMINHADO].

Responda APENAS com um JSON válido, sem markdown, no formato:
{"aprovado": true|false, "violacoes": ["R01", ...], "sugestao": "o que corrigir, em 1 frase"}
`.trim(),
        [{ role: "user", content: `PERGUNTA:\n${question}\n\nRESPOSTA:\n${draft}` }],
    ));

    if (critique.aprovado) {
        return { draft, final: draft, critique };
    }

    // Passo 3: reescrita com base na crítica
    const final = await callModel(system, [
        ...messages,
        { role: "assistant", content: draft },
        {
            role: "user",
            content: `[AUDITORIA INTERNA] A resposta anterior foi reprovada. Violações: ${critique.violacoes.join(", ") || "não especificadas"}. ` +
                `Correção sugerida: ${critique.sugestao}\nReescreva a resposta completa ao beneficiário, corrigindo as violações e mantendo o formato com a tag na primeira linha.`,
        },
    ]);

    return { draft, final, critique };
}

function parseCritique(raw: string): CritiqueResult {
    try {
        const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
        const parsed = JSON.parse(json);
        return {
            aprovado: parsed.aprovado === true,
            violacoes: Array.isArray(parsed.violacoes) ? parsed.violacoes : [],
            sugestao: String(parsed.sugestao ?? ""),
        };
    } catch {
        // Se o auditor não devolver JSON válido, o padrão seguro é reprovar e reescrever.
        return { aprovado: false, violacoes: [], sugestao: "Revise a resposta garantindo conformidade com todas as regras e o formato." };
    }
}
