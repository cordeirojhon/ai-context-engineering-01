import { DatabaseSync } from "node:sqlite";
import type { Categoria, CritiqueResult, History, MensagemPersistida } from './types.ts';
import { agora, sufixoProtocolo } from "./utils/clock.ts";

export type Sessao = {
    session_id: string;
    carteirinha: string;
    resumo: string;
    resumo_ate_id: number;        // última mensagem já incorporada ao resumo
    consolidado_ate_id: number;   // última mensagem já transformada em memória de longo prazo
}

// Persistência das sessões (memória de curto prazo), da auditoria e dos encaminhamentos.
export class MessageRepository {
    private db: DatabaseSync;

    constructor(db = "atendimento.db") {
        this.db = new DatabaseSync(db);
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                carteirinha TEXT NOT NULL,
                resumo TEXT NOT NULL DEFAULT '',
                resumo_ate_id INTEGER NOT NULL DEFAULT 0,
                consolidado_ate_id INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS critique_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                pergunta TEXT NOT NULL,
                aprovado INTEGER NOT NULL,
                critica_json TEXT NOT NULL,
                rascunho TEXT NOT NULL,
                resposta_final TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS escalations (
                protocolo TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                carteirinha TEXT NOT NULL,
                motivo TEXT NOT NULL,
                mensagem TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // Migração de bancos criados antes da memória: a origem de cada mensagem
        // permite excluir da memória de longo prazo os turnos tratados pela guarda crítica.
        const colunas = this.db.prepare("PRAGMA table_info(messages)").all() as { name: string }[];
        if (!colunas.some(c => c.name === "origem")) {
            this.db.exec("ALTER TABLE messages ADD COLUMN origem TEXT");
        }
    }

    // Garante que a sessão pertence ao beneficiário. Sem isso, "--sessao <id> --beneficiario <outro>"
    // carregaria o histórico de outra pessoa.
    openSession(sessionId: string, carteirinha: string): Sessao {
        const existente = this.getSession(sessionId);
        if (existente) {
            if (existente.carteirinha !== carteirinha) {
                throw new Error(`A sessão ${sessionId} pertence a outro beneficiário.`);
            }
            return existente;
        }

        // Sessões gravadas antes da tabela "sessions" existir são adotadas pelo beneficiário atual.
        this.db.prepare("INSERT INTO sessions (session_id, carteirinha) VALUES (?, ?)").run(sessionId, carteirinha);
        return this.getSession(sessionId)!;
    }

    getSession(sessionId: string): Sessao | undefined {
        return this.db.prepare(
            "SELECT session_id, carteirinha, resumo, resumo_ate_id, consolidado_ate_id FROM sessions WHERE session_id = ?"
        ).get(sessionId) as Sessao | undefined;
    }

    save(sessionId: string, message: History, origem?: string): number {
        const { lastInsertRowid } = this.db.prepare(
            "INSERT INTO messages (session_id, role, content, origem) VALUES (?, ?, ?, ?)"
        ).run(sessionId, message.role, message.content, origem ?? null);
        this.touch(sessionId);
        return Number(lastInsertRowid);
    }

    load(sessionId: string): History[] {
        return this.loadSince(sessionId, 0).map(({ role, content }) => ({ role, content }));
    }

    loadSince(sessionId: string, afterId: number): MensagemPersistida[] {
        return this.db.prepare(
            "SELECT id, role, content, origem FROM messages WHERE session_id = ? AND id > ? ORDER BY id ASC"
        ).all(sessionId, afterId) as MensagemPersistida[];
    }

    userQuestions(sessionId: string): string[] {
        const rows = this.db.prepare(
            "SELECT content FROM messages WHERE session_id = ? AND role = 'user' ORDER BY id ASC"
        ).all(sessionId) as { content: string }[];
        return rows.map(r => r.content);
    }

    updateSummary(sessionId: string, resumo: string, ateId: number): void {
        this.db.prepare(
            "UPDATE sessions SET resumo = ?, resumo_ate_id = ?, updated_at = CURRENT_TIMESTAMP WHERE session_id = ?"
        ).run(resumo, ateId, sessionId);
    }

    markConsolidated(sessionId: string, ateId: number): void {
        this.db.prepare(
            "UPDATE sessions SET consolidado_ate_id = ?, updated_at = CURRENT_TIMESTAMP WHERE session_id = ?"
        ).run(ateId, sessionId);
    }

    // Sessões do beneficiário com mensagens ainda não transformadas em memória
    // (ex.: o processo caiu antes do "sair").
    pendingConsolidation(carteirinha: string): Sessao[] {
        return this.db.prepare(`
            SELECT s.session_id, s.carteirinha, s.resumo, s.resumo_ate_id, s.consolidado_ate_id
            FROM sessions s
            WHERE s.carteirinha = ?
              AND EXISTS (SELECT 1 FROM messages m WHERE m.session_id = s.session_id AND m.id > s.consolidado_ate_id)
            ORDER BY s.created_at ASC
        `).all(carteirinha) as Sessao[];
    }

    private touch(sessionId: string) {
        this.db.prepare("UPDATE sessions SET updated_at = CURRENT_TIMESTAMP WHERE session_id = ?").run(sessionId);
    }

    // Trilha de auditoria da autocrítica: guarda o veredito (JSON), o rascunho e a resposta final.
    logCritique(sessionId: string, pergunta: string, critica: CritiqueResult, rascunho: string, respostaFinal: string): void {
        this.db.prepare(
            "INSERT INTO critique_log (session_id, pergunta, aprovado, critica_json, rascunho, resposta_final) VALUES (?, ?, ?, ?, ?, ?)"
        ).run(sessionId, pergunta, critica.aprovado ? 1 : 0, JSON.stringify(critica), rascunho, respostaFinal);
    }

    listCritiques(options: { limit: number; somenteReprovadas: boolean }) {
        return this.db.prepare(`
            SELECT created_at, session_id, pergunta, aprovado, critica_json, rascunho, resposta_final
            FROM critique_log
            ${options.somenteReprovadas ? "WHERE aprovado = 0" : ""}
            ORDER BY id DESC LIMIT ?
        `).all(options.limit) as {
            created_at: string; session_id: string; pergunta: string; aprovado: number;
            critica_json: string; rascunho: string; resposta_final: string;
        }[];
    }

    // Simula a abertura de um chamado para a fila de atendimento humano.
    escalate(sessionId: string, carteirinha: string, motivo: Categoria | string, mensagem: string): string {
        const protocolo = `ATD-${agora().toISOString().replace(/\D/g, "").slice(0, 14)}-${sufixoProtocolo()}`;
        this.db.prepare(
            "INSERT INTO escalations (protocolo, session_id, carteirinha, motivo, mensagem) VALUES (?, ?, ?, ?, ?)"
        ).run(protocolo, sessionId, carteirinha, motivo, mensagem);
        return protocolo;
    }
}
