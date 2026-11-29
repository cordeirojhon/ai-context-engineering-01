import { normalize } from "../utils/normalize.ts";

// Perguntas anafóricas ("aquele meu pedido", "tem novidade?") não se parecem semanticamente
// com a memória a que se referem: na calibração, ficaram com cosseno 0,61–0,64, o mesmo patamar
// de perguntas sem relação nenhuma (até 0,63). Nenhum limite de similaridade separa os dois casos.
// Quando o beneficiário se refere explicitamente a um atendimento anterior, a recuperação passa a
// considerar também os fatos mais recentes (ver MemoryRepository.search).
const PADROES: RegExp[] = [
    /\b(aquele|aquela|aqueles|aquelas)\b/,
    /\bque (eu )?(abri|fiz|pedi|solicitei|comentei|falei|mencionei|enviei|mandei)\b/,
    /\b(meu|minha|o meu|a minha) (pedido|processo|protocolo|chamado|solicitacao|contestacao|reclamacao|reembolso|autorizacao)\b/,
    /\b(da|na) (ultima|outra) vez\b/,
    /\b(anteriormente|da outra conversa|conversa anterior|atendimento anterior|lembra|lembram)\b/,
    /\b(alguma )?novidade\b/,
    /\b(andamento|status) d[oa] (meu|minha)\b/,
];

export function referenciaAoPassado(pergunta: string): boolean {
    const texto = normalize(pergunta);
    return PADROES.some(p => p.test(texto));
}
