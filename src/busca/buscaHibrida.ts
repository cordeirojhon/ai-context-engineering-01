import type { Candidato, ParametrosBusca } from '../tipos.ts';
import type { ChunkBusca } from './repositorioVetorial.ts';
import { cosseno, escoreHibrido, escorePalavrasChave } from './escores.ts';

// Busca híbrida em duas etapas, com papéis diferentes:
//   1. FILTRO: só passa o trecho cuja similaridade de cosseno com a pergunta é >= threshold (padrão 0.7).
//      É o que decide se a base "sabe" responder; se nenhum passa, a resposta é "não encontrado", sem LLM.
//   2. ORDENAÇÃO: entre os aprovados, o escore híbrido (alpha * cosseno + (1 - alpha) * palavras-chave)
//      define quais entram no contexto (topK). As palavras-chave desempatam trechos semanticamente
//      parecidos a favor do que contém os termos exatos da pergunta (ex.: "ressonância", "ouvidoria").
// Devolve TODOS os candidatos, marcados, para que o modo --debug mostre também os que ficaram de fora.
export function buscaHibrida(
    pergunta: string,
    embeddingPergunta: number[],
    chunks: ChunkBusca[],
    p: ParametrosBusca,
): Candidato[] {
    const candidatos: Candidato[] = chunks.map(c => {
        const sem = cosseno(embeddingPergunta, c.embedding);
        const kw = escorePalavrasChave(pergunta, c.texto);
        return {
            chunkId: c.id,
            fonte: c.fonte,
            secao: c.secao,
            texto: c.texto,
            cosseno: sem,
            palavrasChave: kw,
            hibrido: escoreHibrido(sem, kw, p.alpha),
            acimaDoThreshold: sem >= p.threshold,
            injetado: false,
        };
    });

    candidatos.sort((a, b) => Number(b.acimaDoThreshold) - Number(a.acimaDoThreshold) || b.hibrido - a.hibrido);
    candidatos.filter(c => c.acimaDoThreshold).slice(0, p.topK).forEach(c => { c.injetado = true; });
    return candidatos;
}
