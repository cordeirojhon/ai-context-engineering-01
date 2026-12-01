import { readdirSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

export type Descoberta = {
    arquivos: string[];     // caminhos relativos à raiz do projeto, com "/", em ordem alfabética
    ignorados: string[];    // arquivos com extensão não suportada
}

// Percorre o diretório recursivamente e devolve os arquivos com as extensões aceitas.
// Pastas ocultas (.git, .cache...) e node_modules são puladas.
export function descobrirArquivos(diretorio: string, extensoes: string[], raiz = process.cwd()): Descoberta {
    if (!statSync(diretorio, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(`Diretório não encontrado: ${diretorio}`);
    }
    const aceitas = new Set(extensoes.map(e => e.toLowerCase()));
    const arquivos: string[] = [];
    const ignorados: string[] = [];

    const visitar = (dir: string) => {
        for (const entrada of readdirSync(dir, { withFileTypes: true })) {
            if (entrada.name.startsWith('.') || entrada.name === 'node_modules') continue;
            const caminho = join(dir, entrada.name);
            if (entrada.isDirectory()) {
                visitar(caminho);
            } else if (entrada.isFile()) {
                const rel = relative(raiz, caminho).split(sep).join('/');
                (aceitas.has(extname(entrada.name).toLowerCase()) ? arquivos : ignorados).push(rel);
            }
        }
    };
    visitar(diretorio);

    return { arquivos: arquivos.sort(), ignorados: ignorados.sort() };
}
