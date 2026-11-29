import type { History } from '../types.ts';
import { callModel } from "./callModel.ts";

// Resumo incremental: o resumo anterior + as mensagens que estão saindo da janela viram um novo resumo.
// Assim nenhuma mensagem é descartada sem antes ser incorporada ao resumo.
export async function summarizeHistory(messages: History[], resumoAnterior = ""): Promise<string> {
    const systemPrompt = `
Você resume conversas de atendimento de um plano de saúde para que o atendimento continue sem perda de contexto.
Escreva um único parágrafo, em ordem cronológica, com: as perguntas do beneficiário, as respostas e orientações dadas,
os encaminhamentos (com número de protocolo, se houver) e preferências que o beneficiário manifestou.
Se houver um resumo anterior, incorpore-o ao novo resumo sem perder informações.
Não inclua senhas, CPF ou dados de cartão.
`.trim();

    const conteudo = [
        resumoAnterior ? `RESUMO ANTERIOR:\n${resumoAnterior}\n` : "",
        "MENSAGENS:",
        messages.map(m => `${m.role === "user" ? "BENEFICIÁRIO" : "ASSISTENTE"}: ${m.content}`).join("\n"),
    ].join("\n");

    return (await callModel(systemPrompt, [{ role: "user", content: conteudo }])).trim();
}
