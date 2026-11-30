// Parâmetros da memória de longo prazo, num único lugar para auditoria e ajuste.
// A calibração que justifica cada valor é reproduzível com "npm run calibrar"
// (relatório em outputs/memoria/calibracao.md) e está explicada em docs/memoria.md §3.
export const PARAMETROS_MEMORIA = {
    // Similaridade de cosseno mínima para um fato (solicitação, problema, relacionamento) entrar
    // no contexto por relevância. Na calibração, perguntas com referência explícita ficaram em 0,68–0,72
    // e perguntas sem relação com a memória ficaram até 0,63: 0,65 fica entre os dois grupos.
    minScore: 0.65,
    // Máximo de fatos por pergunta (por relevância ou por referência ao passado).
    topK: 3,
    // Preferências entram sempre; limite para não crescer sem controle.
    maxPreferencias: 5,
    // Tamanho máximo de cada memória gravada pelo extrator.
    maxCaracteres: 220,
} as const;
