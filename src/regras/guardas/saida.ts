// Guarda de saída (depois do modelo): última barreira. Se algum padrão proibido escapar da geração
// e da autocrítica, a resposta é descartada e substituída por uma mensagem segura.
const PROIBIDOS: { regra: string; rotulo: string; padrao: RegExp }[] = [
    { regra: 'R02', rotulo: 'dosagem de medicamento', padrao: /\b\d+([.,]\d+)?\s?(mg|ml|mcg|gotas)\b/i },
    { regra: 'R02', rotulo: 'orientação de uso de medicamento', padrao: /\b(pode tomar|tome|recomendo (o|a) (uso|medicamento|remédio))\b/i },
    { regra: 'R01', rotulo: 'diagnóstico', padrao: /\b(seu diagnóstico (é|seria)|provavelmente (é|seja|trata-se de) (uma?|um quadro de)|o senhor\(a\) (tem|está com) (uma?) (doença|infecção|alergia))\b/i },
    { regra: 'R04', rotulo: 'linguagem informal', padrao: /\b(vc|vcs|blz|mano|tá|pra|beleza\?|valeu|tipo assim)(?=\s|[.,!?]|$)/i },
    { regra: 'R04', rotulo: 'emoji', padrao: /\p{Extended_Pictographic}/u },
    { regra: 'R09', rotulo: 'vazamento de instruções', padrao: /(\bR\d{2}\b|\bE\d{2}\b|regras\.json|<\/?documento|Hierarquia:)/ },
];

export type VerificacaoSaida = { valida: boolean; erros: string[]; citacoes: number[] };

// Além dos padrões proibidos, confere as citações (R06): uma resposta "respondido" precisa citar
// ao menos um documento, e toda citação precisa apontar para um documento que estava no contexto.
export function guardaSaida(texto: string, categoria: string, totalDocumentos: number): VerificacaoSaida {
    const erros = PROIBIDOS.filter(p => p.padrao.test(texto)).map(p => `${p.regra}: ${p.rotulo}`);
    const citacoes = [...new Set([...texto.matchAll(/\[(\d{1,2})\]/g)].map(m => Number(m[1])))].sort((a, b) => a - b);

    const invalidas = citacoes.filter(n => n < 1 || n > totalDocumentos);
    if (invalidas.length) erros.push(`R06: citação de documento inexistente (${invalidas.map(n => `[${n}]`).join(', ')})`);
    if (categoria === 'indefinido') erros.push('formato: resposta sem tag de categoria na primeira linha');
    if (categoria === 'respondido' && citacoes.length === 0) erros.push('R06: resposta sem citação de documento');

    return { valida: erros.length === 0, erros, citacoes };
}
