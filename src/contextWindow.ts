import type { History } from './types.ts';

// Histórico da sessão com janela deslizante (mantém as N interações mais recentes).
export class ContextWindow {
    private history: History[] = [];
    private maxInteractions: number;

    constructor(maxInteractions: number = 10) {
        this.maxInteractions = maxInteractions;
    }

    addUserMessage(content: string): History {
        return this.push({ role: "user", content });
    }

    addAssistantMessage(content: string): History {
        return this.push({ role: "assistant", content });
    }

    restore(message: History) {
        this.history.push(message);
    }

    removeLast() {
        this.history.pop();
    }

    getMessages(): History[] {
        return this.history;
    }

    private push(message: History): History {
        this.history.push(message);
        const limit = this.maxInteractions * 2; // cada interação = usuário + assistente
        if (this.history.length > limit) {
            this.history = this.history.slice(-limit);
        }
        return message;
    }
}
