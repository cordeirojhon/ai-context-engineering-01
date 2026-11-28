
export type History = {
    role: 'user' | 'assistant' | 'system';
    content: string;
}

export type ValidationResult = {
    isValid: boolean;
    errors: string[];
}

// Categoria final de cada atendimento: é ela que os testes comparam.
export type Categoria = 'respondido' | 'recusado' | 'encaminhado' | 'indefinido';

export type Regra = {
    id: string;
    titulo: string;
    descricao: string;
}

export type Gatilho = Regra & {
    acao: string;
}

export type Politica = {
    versao: string;
    empresa: string;
    escopo: {
        permitido: string[];
        foraDoEscopo: string[];
    };
    regras: Regra[];
    escalonamento: Gatilho[];
}

export type Beneficiario = {
    carteirinha: string;
    nome: string;
    plano: 'Essencial' | 'Plus' | 'Premium';
    dataAdesao: string;
    cidade: string;
    doencasPreexistentes: string[];
    portabilidade: boolean;
}

export type Trecho = {
    source: string;
    chunk: string;
    score: number;
}

export type CritiqueResult = {
    aprovado: boolean;
    violacoes: string[];
    sugestao: string;
}

export type AssistantResult = {
    categoria: Categoria;
    resposta: string;            // texto exibido ao usuário (sem a tag de categoria)
    bruta: string;               // texto completo gerado (com a tag)
    origem: 'guarda-entrada' | 'guarda-critica' | 'modelo' | 'guarda-saida';
    regraAcionada?: string;
    critica?: CritiqueResult;
    rascunho?: string;           // primeira versão gerada, antes da autocrítica
    trechos: Trecho[];
    errosSaida?: string[];
}
