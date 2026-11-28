import { DatabaseSync } from "node:sqlite";
import type { Categoria, CritiqueResult, History } from './types.ts';

// Persistência das sessões e dos encaminhamentos para atendimento humano.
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
    }

    save(sessionId: string, message: History): void {
        this.db.prepare(
            "INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)"
        ).run(sessionId, message.role, message.content);
    }

    load(sessionId: string): History[] {
        const rows = this.db.prepare(
            "SELECT role, content FROM messages WHERE session_id = ? ORDER BY id ASC"
        ).all(sessionId) as History[];

        return rows.map(row => ({ role: row.role, content: row.content }));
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
        const protocolo = `ATD-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`;
        this.db.prepare(
            "INSERT INTO escalations (protocolo, session_id, carteirinha, motivo, mensagem) VALUES (?, ?, ?, ?, ?)"
        ).run(protocolo, sessionId, carteirinha, motivo, mensagem);
        return protocolo;
    }
}
