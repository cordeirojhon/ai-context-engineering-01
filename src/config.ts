import type { ParametrosBusca } from './tipos.ts';

// Parâmetros do pipeline num lugar só. Os valores da busca foram calibrados com
// gemini-embedding-001 nesta base (ver outputs/validacao/calibracao.md).
export const CONFIG = {
    // Ingestão
    diretorioBase: 'docs/base-de-conhecimento',
    extensoes: ['.txt', '.md', '.markdown'],
    tamanhoChunk: 800,          // caracteres por chunk (sem contar o prefixo "Título › Seção")
    loteEmbeddings: 50,         // textos por requisição de embedding

    // Base vetorial (SQLite)
    db: process.env.VECTOR_DB ?? 'vector_db.db',

    // Busca híbrida
    busca: {
        threshold: 0.7,         // similaridade de cosseno mínima para um trecho entrar no contexto
        topK: 4,                // máximo de trechos injetados
        alpha: 0.7,             // peso do semântico na ordenação híbrida (0.3 para palavras-chave)
    } satisfies ParametrosBusca,

    // Entrada
    maxCaracteresPergunta: 1000,
};

// Versão do chunking: entra na assinatura de cada documento. Se a forma de dividir mudar,
// a próxima ingestão reprocessa tudo, mesmo que os arquivos não tenham mudado.
export const VERSAO_CHUNKING = '3';
