import { DatabaseSync } from "node:sqlite";
import type { Memoria, TipoMemoria } from '../types.ts';
import { cosineSimilarity } from "../utils/cosineSimilarity.ts";
import { agoraSQL } from "../utils/clock.ts";
import { PARAMETROS_MEMORIA } from "./parametros.ts";

type Linha = {
    id: number; tipo: TipoMemoria; conteudo: string; session_id: string;
    embeddings: string; updated_at: string;
}

export type OpcoesBusca = {
    excluirSessao?: string;     // memórias da sessão atual já estão no histórico
    topK?: number;              // máximo de memórias factuais (solicitação, problema, relacionamento)
    minScore?: number;          // similaridade mínima (cosseno) para uma memória factual entrar por relevância
    maxPreferencias?: number;
    referenciaPassado?: boolean;  // a pergunta cita um atendimento anterior ("aquele pedido", "que eu abri")
}

// Memória de longo prazo: fatos sobre o cliente que valem entre sessões, guardados por carteirinha.
// Cada fato tem tipo, texto curto, embedding (para recuperação por relevância) e a sessão de origem.
export class MemoryRepository {
    private db: DatabaseSync;

    constructor(db = "atendimento.db") {
        this.db = new DatabaseSync(db);
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS customer_memory (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                carteirinha TEXT NOT NULL,
                tipo TEXT NOT NULL CHECK (tipo IN ('preferencia', 'solicitacao', 'problema', 'relacionamento')),
                conteudo TEXT NOT NULL,
                embeddings TEXT NOT NULL,
                session_id TEXT NOT NULL,
                ativo INTEGER NOT NULL DEFAULT 1,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_customer_memory_carteirinha ON customer_memory (carteirinha, ativo);
        `);
    }

    add(carteirinha: string, tipo: TipoMemoria, conteudo: string, embeddings: number[], sessionId: string): number {
        const { lastInsertRowid } = this.db.prepare(
            "INSERT INTO customer_memory (carteirinha, tipo, conteudo, embeddings, session_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).run(carteirinha, tipo, conteudo, JSON.stringify(embeddings), sessionId, agoraSQL(), agoraSQL());
        return Number(lastInsertRowid);
    }

    // Atualizar = desativar a versão antiga e criar a nova: o histórico de mudanças fica auditável.
    update(carteirinha: string, id: number, conteudo: string, embeddings: number[], sessionId: string): number | null {
        const antiga = this.db.prepare(
            "SELECT tipo FROM customer_memory WHERE id = ? AND carteirinha = ? AND ativo = 1"
        ).get(id, carteirinha) as { tipo: TipoMemoria } | undefined;
        if (!antiga) return null;
        this.deactivate(carteirinha, id);
        return this.add(carteirinha, antiga.tipo, conteudo, embeddings, sessionId);
    }

    deactivate(carteirinha: string, id: number): boolean {
        const { changes } = this.db.prepare(
            "UPDATE customer_memory SET ativo = 0, updated_at = ? WHERE id = ? AND carteirinha = ? AND ativo = 1"
        ).run(agoraSQL(), id, carteirinha);
        return Number(changes) > 0;
    }

    forgetAll(carteirinha: string): number {
        const { changes } = this.db.prepare("DELETE FROM customer_memory WHERE carteirinha = ?").run(carteirinha);
        return Number(changes);
    }

    list(carteirinha: string, incluirInativas = false): (Memoria & { ativo: boolean })[] {
        const rows = this.db.prepare(`
            SELECT id, tipo, conteudo, session_id, embeddings, updated_at, ativo FROM customer_memory
            WHERE carteirinha = ? ${incluirInativas ? "" : "AND ativo = 1"} ORDER BY id ASC
        `).all(carteirinha) as (Linha & { ativo: number })[];
        return rows.map(r => ({ ...toMemoria(r), ativo: r.ativo === 1 }));
    }

    // Recuperação seletiva (evita uso excessivo ou irrelevante de memória):
    // - preferências são poucas e valem para qualquer resposta (ex.: forma de tratamento): entram sempre;
    // - fatos (solicitações, problemas, relacionamento) entram por relevância semântica (cosseno >= minScore)
    //   ou, se a pergunta cita explicitamente um atendimento anterior, por recência;
    // - no máximo topK fatos por pergunta.
    // Usa só o cosseno (sem o componente de palavras-chave do RAG): na calibração, termos genéricos
    // como "plano" aproximavam memórias sem relação com a pergunta (ver docs/memoria.md §3).
    search(carteirinha: string, pergunta: string, perguntaEmbeddings: number[], opcoes: OpcoesBusca = {}): Memoria[] {
        const {
            excluirSessao,
            topK = PARAMETROS_MEMORIA.topK,
            minScore = PARAMETROS_MEMORIA.minScore,
            maxPreferencias = PARAMETROS_MEMORIA.maxPreferencias,
            referenciaPassado = false,
        } = opcoes;
        const rows = (this.db.prepare(
            "SELECT id, tipo, conteudo, session_id, embeddings, updated_at FROM customer_memory WHERE carteirinha = ? AND ativo = 1"
        ).all(carteirinha) as Linha[]).filter(r => r.session_id !== excluirSessao);

        const pontuadas = rows.map(r => ({
            ...toMemoria(r),
            score: cosineSimilarity(perguntaEmbeddings, JSON.parse(r.embeddings)),
        }));

        const preferencias = pontuadas
            .filter(m => m.tipo === "preferencia")
            .sort((a, b) => b.id - a.id)
            .slice(0, maxPreferencias);

        const candidatos = pontuadas.filter(m => m.tipo !== "preferencia");
        const relevantes = candidatos.filter(m => m.score >= minScore).sort((a, b) => b.score - a.score);
        const recentes = referenciaPassado ? [...candidatos].sort((a, b) => b.id - a.id) : [];
        const fatos = [...new Map([...relevantes, ...recentes].map(m => [m.id, m])).values()].slice(0, topK);

        return [...preferencias, ...fatos];
    }
}

function toMemoria(r: Linha): Memoria {
    return {
        id: r.id,
        tipo: r.tipo,
        conteudo: r.conteudo,
        sessionId: r.session_id,
        atualizadoEm: r.updated_at.slice(0, 10),
    };
}
