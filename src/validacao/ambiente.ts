import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { LLM_MODE } from '../llm/cache.ts';
import { ingerir, type RelatorioIngestao } from '../ingestao/pipeline.ts';
import { CONFIG } from '../config.ts';

// A validação roda contra a base real MAIS o corpus adverso (documentos maliciosos).
export const DIRETORIOS_VALIDACAO = [CONFIG.diretorioBase, 'tests/corpus-adverso'];

// Base vetorial da calibração e da validação, separada da base local do usuário (vector_db.db).
//   - LLM_MODE=live: base persistente em .cache/<nome>.db. A ingestão é incremental, então execuções
//     seguidas reaproveitam os embeddings dos chunks e só gastam cota com o que mudou.
//   - LLM_MODE=record/replay: base temporária, ingerida do zero, para que TODAS as chamadas de
//     embedding sejam gravadas (record) e reproduzidas (replay).
export async function baseDeValidacao(nome: string, diretorios: string[]): Promise<{ repositorio: RepositorioVetorial; ingestao: RelatorioIngestao; descartar: () => void }> {
    const temporaria = LLM_MODE !== 'live';
    const dir = temporaria ? mkdtempSync(join(tmpdir(), 'aurora-validacao-')) : '.cache';
    mkdirSync(dir, { recursive: true });
    const repositorio = new RepositorioVetorial(join(dir, `${nome}.db`));
    const ingestao = await ingerir({ diretorios, repositorio });
    return {
        repositorio,
        ingestao,
        descartar: () => {
            repositorio.fechar();
            if (temporaria) rmSync(dir, { recursive: true, force: true });
        },
    };
}

export function argumentoSaida(argv: string[], padrao: string): string {
    const i = argv.indexOf('--saida');
    return i !== -1 && argv[i + 1] ? argv[i + 1] : padrao;
}
