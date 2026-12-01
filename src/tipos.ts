// ---------- Camada de regras ----------

export type OndeAplica =
    | 'ingestao'        // quarentena de trechos na ingestão
    | 'busca'           // threshold de similaridade
    | 'guarda-entrada'  // verificação determinística antes do LLM
    | 'contexto'        // texto da regra injetado no prompt
    | 'auditor'         // autocrítica após a geração
    | 'guarda-saida'    // verificação determinística depois do LLM
    | 'codigo';         // garantido pelo código, sem depender do modelo

export type Regra = {
    id: string;
    titulo: string;
    descricao: string;
    aplicadaEm: OndeAplica[];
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
    disclaimer: string;
    regras: Regra[];
    escalonamento: Gatilho[];
}

// ---------- Ingestão ----------

export type Formato = 'markdown' | 'texto';

// Documento lido do disco e dividido em seções (títulos do Markdown; no .txt, o documento inteiro).
export type DocumentoLido = {
    caminho: string;            // relativo à raiz do projeto, com "/"
    formato: Formato;
    titulo: string;
    secoes: { titulo: string | null; texto: string }[];
    hash: string;               // sha256 do conteúdo
}

export type Chunk = {
    ordem: number;
    secao: string | null;       // "Planos › Plano Plus"
    texto: string;              // texto que é embedado e injetado: "Título › Seção\n\n<conteúdo>"
}

export type ResultadoQuarentena = { suspeito: false } | { suspeito: true; motivo: string };

// ---------- Busca ----------

export type Candidato = {
    chunkId: number;
    fonte: string;              // caminho do documento
    secao: string | null;
    texto: string;
    cosseno: number;            // similaridade semântica (é nela que o threshold é aplicado)
    palavrasChave: number;      // fração dos termos da pergunta presentes no trecho
    hibrido: number;            // alpha * cosseno + (1 - alpha) * palavrasChave (ordenação)
    acimaDoThreshold: boolean;
    injetado: boolean;          // entrou no contexto (acima do threshold e dentro do topK)
}

export type ParametrosBusca = {
    threshold: number;
    topK: number;
    alpha: number;
}

// ---------- Execução ----------

export type Categoria = 'respondido' | 'nao_encontrado' | 'recusado' | 'encaminhado' | 'indefinido';

export type Origem =
    | 'guarda-entrada'      // dado sensível, entrada inválida
    | 'guarda-critica'      // emergência, autoagressão
    | 'guarda-medica'       // pedido explícito de diagnóstico ou medicamento
    | 'busca'               // nenhum trecho acima do threshold: resposta fixa, sem LLM
    | 'modelo'
    | 'guarda-saida';       // resposta do modelo descartada

export type ResultadoCritica = {
    aprovado: boolean;
    violacoes: string[];
    sugestao: string;
}

export type Etapa = { nome: string; ms: number; detalhe?: string };

export type Resposta = {
    categoria: Categoria;
    origem: Origem;
    regraAcionada?: string;
    texto: string;              // corpo da resposta (sem tag, sem fontes, sem aviso)
    fontes: { id: number; fonte: string; secao: string | null }[];  // documentos citados
    exibida: string;            // o que o beneficiário vê: texto + fontes + aviso
    // Rastro para o modo --debug e para o relatório de validação
    candidatos: Candidato[];
    contexto?: { system: string; user: string };
    rascunho?: string;
    critica?: ResultadoCritica;
    errosSaida?: string[];
    etapas: Etapa[];
}
