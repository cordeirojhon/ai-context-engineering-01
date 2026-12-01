import { parseArgs } from 'node:util';
import { CONFIG } from '../config.ts';
import { RepositorioVetorial } from '../busca/repositorioVetorial.ts';
import { ingerir } from '../ingestao/pipeline.ts';
import { debugIngestao } from './debug.ts';

// Uso: npm run ingest -- [--dir docs/base-de-conhecimento] [--dir outra/pasta] [--recriar] [--debug]
const { values: args } = parseArgs({
    options: {
        dir: { type: 'string', multiple: true },
        recriar: { type: 'boolean', default: false },
        debug: { type: 'boolean', default: false },
    },
});

const diretorios = args.dir?.length ? args.dir : [CONFIG.diretorioBase];
const repositorio = new RepositorioVetorial(CONFIG.db);

try {
    const r = await ingerir({ diretorios, repositorio, recriar: args.recriar });
    if (args.debug) debugIngestao(r);

    const conta = (s: string) => r.arquivos.filter(a => a.status === s).length;
    const quarentena = r.arquivos.flatMap(a => a.chunks.filter(c => c.quarentena).map(c => `${a.caminho} › ${c.secao ?? '(sem seção)'}: ${c.quarentena}`));
    const e = repositorio.estatisticas();

    console.log(`Ingestão de ${diretorios.join(', ')} concluída em ${(r.ms / 1000).toFixed(1)}s`);
    console.log(`  arquivos: ${r.arquivos.length} (${conta('novo')} novos, ${conta('atualizado')} atualizados, ${conta('inalterado')} inalterados, ${conta('vazio')} vazios) | ignorados: ${r.ignorados.length} | removidos da base: ${r.removidos.length}`);
    console.log(`  embeddings gerados agora: ${r.embeddingsGerados}`);
    console.log(`  base (${CONFIG.db}): ${e.documentos} documentos, ${e.chunks} chunks, ${e.emQuarentena} em quarentena, ${e.dimensoes ?? 0} dimensões`);
    if (quarentena.length) console.log(`  ⚠ trechos em quarentena (não serão recuperados):\n${quarentena.map(q => `    - ${q}`).join('\n')}`);
} catch (error) {
    console.error(`Erro na ingestão: ${(error as Error).message}`);
    process.exitCode = 1;
} finally {
    repositorio.fechar();
}
