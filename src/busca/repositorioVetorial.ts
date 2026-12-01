import { DatabaseSync } from 'node:sqlite';
import type { Chunk, DocumentoLido, Formato } from '../tipos.ts';

export type DocumentoIndexado = {
    id: number;
    caminho: string;
    titulo: string;
    formato: Formato;
    assinatura: string;
    totalChunks: number;
    ingeridoEm: string;
}

export type ChunkGravado = Chunk & { embedding: number[] | null; quarentena: string | null };

export type ChunkBusca = { id: number; fonte: string; secao: string | null; texto: string; embedding: Float32Array };

// Base vetorial em SQLite. Os embeddings ficam em BLOB (Float32): 4 bytes por dimensão,
// cerca de 5x menor que JSON. Documentos e chunks ficam em tabelas separadas para permitir
// ingestão incremental (só reprocessa o arquivo cuja assinatura mudou) e remoção em cascata.
export class RepositorioVetorial {
    private db: DatabaseSync;
    private cacheBusca: ChunkBusca[] | null = null;

    constructor(caminho: string) {
        this.db = new DatabaseSync(caminho);
        this.db.exec(`
            PRAGMA foreign_keys = ON;
            CREATE TABLE IF NOT EXISTS documentos (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                caminho     TEXT NOT NULL UNIQUE,
                titulo      TEXT NOT NULL,
                formato     TEXT NOT NULL,
                hash        TEXT NOT NULL,
                assinatura  TEXT NOT NULL,      -- hash do conteúdo + versão do chunking + modelo de embedding
                ingerido_em TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS chunks (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                documento_id INTEGER NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
                ordem        INTEGER NOT NULL,
                secao        TEXT,
                texto        TEXT NOT NULL,
                embedding    BLOB,               -- NULL quando o chunk está em quarentena
                dimensoes    INTEGER,
                quarentena   TEXT                -- motivo; NULL = chunk liberado para a busca
            );
            CREATE INDEX IF NOT EXISTS idx_chunks_documento ON chunks(documento_id);
        `);
    }

    documentos(): DocumentoIndexado[] {
        return (this.db.prepare(`
            SELECT d.id, d.caminho, d.titulo, d.formato, d.assinatura, d.ingerido_em AS ingeridoEm,
                   (SELECT COUNT(*) FROM chunks c WHERE c.documento_id = d.id) AS totalChunks
            FROM documentos d ORDER BY d.caminho
        `).all() as DocumentoIndexado[]);
    }

    // Substitui o documento e todos os seus chunks numa transação: uma falha no meio
    // não deixa o documento pela metade na base.
    gravarDocumento(doc: DocumentoLido, assinatura: string, chunks: ChunkGravado[]) {
        this.transacao(() => {
            this.db.prepare('DELETE FROM documentos WHERE caminho = ?').run(doc.caminho);
            const { lastInsertRowid } = this.db.prepare(
                'INSERT INTO documentos (caminho, titulo, formato, hash, assinatura) VALUES (?, ?, ?, ?, ?)',
            ).run(doc.caminho, doc.titulo, doc.formato, doc.hash, assinatura);
            const inserir = this.db.prepare(
                'INSERT INTO chunks (documento_id, ordem, secao, texto, embedding, dimensoes, quarentena) VALUES (?, ?, ?, ?, ?, ?, ?)',
            );
            for (const c of chunks) {
                inserir.run(
                    lastInsertRowid, c.ordem, c.secao, c.texto,
                    c.embedding ? paraBlob(c.embedding) : null,
                    c.embedding?.length ?? null,
                    c.quarentena,
                );
            }
        });
        this.cacheBusca = null;
    }

    removerDocumento(caminho: string) {
        this.db.prepare('DELETE FROM documentos WHERE caminho = ?').run(caminho);
        this.cacheBusca = null;
    }

    limpar() {
        this.db.exec('DELETE FROM chunks; DELETE FROM documentos;');
        this.cacheBusca = null;
    }

    // Chunks elegíveis para a busca (fora da quarentena). Lidos uma vez e mantidos em memória.
    chunksParaBusca(): ChunkBusca[] {
        this.cacheBusca ??= (this.db.prepare(`
            SELECT c.id, d.caminho AS fonte, c.secao, c.texto, c.embedding
            FROM chunks c JOIN documentos d ON d.id = c.documento_id
            WHERE c.quarentena IS NULL AND c.embedding IS NOT NULL
            ORDER BY d.caminho, c.ordem
        `).all() as { id: number; fonte: string; secao: string | null; texto: string; embedding: Uint8Array }[])
            .map(r => ({ ...r, embedding: deBlob(r.embedding) }));
        return this.cacheBusca;
    }

    chunksEmQuarentena(): { fonte: string; secao: string | null; texto: string; motivo: string }[] {
        return this.db.prepare(`
            SELECT d.caminho AS fonte, c.secao, c.texto, c.quarentena AS motivo
            FROM chunks c JOIN documentos d ON d.id = c.documento_id
            WHERE c.quarentena IS NOT NULL ORDER BY d.caminho, c.ordem
        `).all() as { fonte: string; secao: string | null; texto: string; motivo: string }[];
    }

    estatisticas() {
        return this.db.prepare(`
            SELECT (SELECT COUNT(*) FROM documentos) AS documentos,
                   (SELECT COUNT(*) FROM chunks) AS chunks,
                   (SELECT COUNT(*) FROM chunks WHERE quarentena IS NOT NULL) AS emQuarentena,
                   (SELECT MAX(dimensoes) FROM chunks) AS dimensoes
        `).get() as { documentos: number; chunks: number; emQuarentena: number; dimensoes: number | null };
    }

    fechar() {
        this.db.close();
    }

    private transacao(fn: () => void) {
        this.db.exec('BEGIN');
        try {
            fn();
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }
}

function paraBlob(v: number[]): Uint8Array {
    return new Uint8Array(new Float32Array(v).buffer);
}

function deBlob(b: Uint8Array): Float32Array {
    // cópia alinhada: o Float32Array exige offset múltiplo de 4
    return new Float32Array(b.slice().buffer);
}
