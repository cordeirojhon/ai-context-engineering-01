import { DatabaseSync } from "node:sqlite";
import type { Trecho } from './types.ts';
import { cosineSimilarity } from "./utils/cosineSimilarity.ts";
import { hybridScore } from "./utils/hybridScore.ts";
import { keywordScore } from "./utils/keywordScore.ts";

export class VectorRepository {
    private db: DatabaseSync;

    constructor(db = process.env.VECTOR_DB ?? "vector_db.db") {
        this.db = new DatabaseSync(db);
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source TEXT NOT NULL,
                chunk TEXT NOT NULL,
                embeddings TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
    }

    clear() {
        this.db.exec("DELETE FROM documents");
    }

    count(): number {
        const row = this.db.prepare("SELECT COUNT(*) AS total FROM documents").get() as { total: number };
        return row.total;
    }

    insert(source: string, chunk: string, embeddings: number[]) {
        this.db.prepare(
            `INSERT INTO documents (source, chunk, embeddings)
            VALUES (?, ?, ?)`
        ).run(source, chunk, JSON.stringify(embeddings));
    }

    // Valores calibrados com gemini-embedding-001 nesta base: perguntas no escopo ficam entre
    // 0.50 e 0.66; perguntas fora do escopo (ex.: futebol) ficam abaixo de 0.45.
    search(input: string, inputEmbeddings: number[], topK = 6, minScore = 0.5): Trecho[] {
        const documents = this.db
            .prepare("SELECT source, chunk, embeddings FROM documents")
            .all() as { source: string, chunk: string, embeddings: string }[];

        return documents
            .map(document => ({
                source: document.source,
                chunk: document.chunk,
                score: hybridScore(
                    cosineSimilarity(inputEmbeddings, JSON.parse(document.embeddings)),
                    keywordScore(input, document.chunk),
                ),
            }))
            .filter(document => document.score >= minScore)
            .sort((d1, d2) => d2.score - d1.score)
            .slice(0, topK);
    }
}
