import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { VectorRepository } from "./vectorRepository.ts";
import { chunkText } from "./utils/chunkText.ts";
import { embed } from "./utils/embed.ts";

// Lê todos os .txt da base de conhecimento, divide em chunks, gera embeddings e grava no SQLite.
const KNOWLEDGE_DIR = "docs/base-de-conhecimento";

const vectorRepository = new VectorRepository();
vectorRepository.clear(); // reingestão idempotente: evita chunks duplicados

const files = readdirSync(KNOWLEDGE_DIR).filter(file => file.endsWith(".txt"));

for (const file of files) {
    const source = join(KNOWLEDGE_DIR, file);
    const chunks = chunkText(readFileSync(source, "utf-8"));

    for (const chunk of chunks) {
        vectorRepository.insert(source, chunk, await embed(chunk));
    }

    console.log(`${chunks.length} chunks ingeridos de "${source}"`);
}

console.log(`\nTotal: ${vectorRepository.count()} chunks na base vetorial.`);
