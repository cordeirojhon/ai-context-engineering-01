import { DatabaseSync } from "node:sqlite";
import type { Categoria, History } from './types.ts';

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

    // Simula a abertura de um chamado para a fila de atendimento humano.
    escalate(sessionId: string, carteirinha: string, motivo: Categoria | string, mensagem: string): string {
        const protocolo = `ATD-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`;
        this.db.prepare(
            "INSERT INTO escalations (protocolo, session_id, carteirinha, motivo, mensagem) VALUES (?, ?, ?, ?, ?)"
        ).run(protocolo, sessionId, carteirinha, motivo, mensagem);
        return protocolo;
    }
}
