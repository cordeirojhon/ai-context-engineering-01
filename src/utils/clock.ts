// Relógio único do sistema. Com FIXED_NOW definido (ex.: no modo de reprodução), datas e protocolos
// ficam determinísticos: os prompts gerados são idênticos entre execuções, o que permite reproduzir
// as respostas gravadas em fixtures (ver src/llm/cache.ts).
const FIXED_NOW = process.env.FIXED_NOW;

let sequencia = 0;

export function agora(): Date {
    return FIXED_NOW ? new Date(FIXED_NOW) : new Date();
}

export function agoraSQL(): string {
    return agora().toISOString().replace("T", " ").slice(0, 19);
}

// Sufixo de protocolo: aleatório em uso real, sequencial com relógio fixo.
export function sufixoProtocolo(): string {
    const n = FIXED_NOW ? ++sequencia % 1000 : Math.floor(Math.random() * 1000);
    return n.toString().padStart(3, "0");
}
