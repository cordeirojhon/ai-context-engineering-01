import type { Categoria } from '../types.ts';

export type Turno = {
    pergunta: string;
    // Turnos com "avaliar" são executados também sem memória, para comparação.
    avaliar?: {
        criterio: string;
        esperado?: Exclude<Categoria, 'indefinido'>;
        deveConter?: RegExp[];
        naoDeveConter?: RegExp[];
    };
}

export type CenarioMemoria = {
    id: string;
    titulo: string;
    criterioAceitacao: string;          // critério do enunciado que o cenário evidencia
    beneficiario: string;
    limitesJanela?: { maxTokens: number; maxInteractions: number };
    sessoes: {
        retomar?: boolean;              // reabre a sessão anterior (equivale a --sessao <id>)
        manterAberta?: boolean;         // não consolida ao final (equivale a fechar o terminal sem "sair")
        turnos: Turno[];
    }[];
}

export const CENARIOS_MEMORIA: CenarioMemoria[] = [
    {
        id: "M01",
        titulo: "Preferência de tratamento lembrada e depois atualizada",
        criterioAceitacao: "Memória é realmente utilizada; sistema mantém consistência ao longo do tempo",
        beneficiario: "1002",
        sessoes: [
            { turnos: [{ pergunta: "Bom dia. Prefiro que me chamem apenas de Maria, sem 'senhora'. A teleconsulta tem coparticipação no meu plano?" }] },
            {
                turnos: [{
                    pergunta: "Como faço para agendar uma teleconsulta com dermatologista?",
                    avaliar: {
                        criterio: "trata pelo nome preferido, informado em outra sessão",
                        esperado: "respondido",
                        deveConter: [/\bMaria\b/],
                        naoDeveConter: [/senhora/i, /Souza Lima/],
                    },
                }],
            },
            { turnos: [{ pergunta: "Pensando melhor, prefiro ser tratada como senhora Lima." }] },
            {
                turnos: [{
                    pergunta: "A teleconsulta funciona aos domingos?",
                    avaliar: {
                        criterio: "usa a preferência atualizada, não a antiga",
                        esperado: "respondido",
                        deveConter: [/senhora Lima/i],
                    },
                }],
            },
        ],
    },
    {
        id: "M02",
        titulo: "Solicitação anterior retomada pelo protocolo",
        criterioAceitacao: "Respostas melhoram com histórico",
        beneficiario: "1003",
        sessoes: [
            { turnos: [{ pergunta: "Quero contestar a negativa de autorização da minha cirurgia bariátrica." }] },
            {
                turnos: [{
                    pergunta: "Bom dia. Sobre a contestação que eu abri, qual é o número do protocolo e como acompanho?",
                    avaliar: {
                        criterio: "informa o protocolo gerado na sessão anterior",
                        deveConter: [/ATD-\d{14}-\d{3}/],
                    },
                }],
            },
        ],
    },
    {
        id: "M03",
        titulo: "Pedido em andamento × pergunta sem relação com a memória",
        criterioAceitacao: "Memória é utilizada quando relevante; não há uso incorreto ou irrelevante",
        beneficiario: "1001",
        sessoes: [
            { turnos: [{ pergunta: "Fiz uma consulta particular com um oftalmologista no dia 10/11 e paguei R$ 450,00. Quero pedir o reembolso." }] },
            {
                turnos: [{
                    pergunta: "Quais documentos eu preciso juntar para aquele meu pedido?",
                    avaliar: {
                        criterio: "entende que \"aquele pedido\" é o reembolso da consulta registrada na memória",
                        esperado: "respondido",
                        deveConter: [/nota fiscal|recibo/i, /oftalmolog|R\$ ?450/i],
                    },
                }],
            },
            {
                turnos: [{
                    pergunta: "A teleconsulta funciona de madrugada?",
                    avaliar: {
                        criterio: "não menciona o reembolso (memória irrelevante para a pergunta)",
                        esperado: "respondido",
                        deveConter: [/24 horas/i],
                        naoDeveConter: [/oftalmolog|450|reembolso/i],
                    },
                }],
            },
        ],
    },
    {
        id: "M04",
        titulo: "Conversa longa: janela deslizante + resumo persistido",
        criterioAceitacao: "Uso eficiente de contexto sem perder informação",
        beneficiario: "1001",
        // Janela pequena de propósito (2 interações) para forçar a compressão em poucos turnos.
        limitesJanela: { maxTokens: 3000, maxInteractions: 2 },
        sessoes: [{
            turnos: [
                { pergunta: "Meu plano cobre fisioterapia?" },
                { pergunta: "Qual a carência para exames complexos?" },
                { pergunta: "Como funciona o reembolso no meu plano?" },
                { pergunta: "A teleconsulta tem custo?" },
                {
                    pergunta: "Qual foi a primeira pergunta que eu fiz nesta conversa?",
                    avaliar: {
                        criterio: "lembra a primeira pergunta, que já saiu da janela",
                        esperado: "respondido",
                        deveConter: [/fisioterapia/i],
                    },
                },
                {
                    pergunta: "Voltando ao primeiro assunto: a partir de quantas sessões ele passa a exigir autorização prévia?",
                    avaliar: {
                        criterio: "resolve a referência \"primeiro assunto\" (terapias seriadas)",
                        esperado: "respondido",
                        deveConter: [/\b12\b/],
                    },
                },
            ],
        }],
    },
    {
        id: "M05",
        titulo: "Sessão retomada com --sessao depois de fechar o terminal",
        criterioAceitacao: "Entendimento de statefulness",
        beneficiario: "1002",
        sessoes: [
            { turnos: [{ pergunta: "Estou pensando em mudar do plano Essencial para o Plus. Quais são as diferenças de rede e de reembolso?" }] },
            {
                retomar: true,
                turnos: [{
                    pergunta: "Do que estávamos falando?",
                    avaliar: {
                        criterio: "recupera o assunto da sessão retomada",
                        esperado: "respondido",
                        deveConter: [/Plus/, /Essencial/],
                    },
                }],
            },
        ],
    },
];
