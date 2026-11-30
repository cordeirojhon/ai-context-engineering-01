import type { Beneficiario, MensagemPersistida, TipoMemoria } from '../types.ts';
import type { MessageRepository } from '../messageRepository.ts';
import type { MemoryRepository } from './memoryRepository.ts';
import { callModel } from "../utils/callModel.ts";
import { embed } from "../utils/embed.ts";
import { agora } from "../utils/clock.ts";
import { PARAMETROS_MEMORIA } from "./parametros.ts";

const TIPOS: TipoMemoria[] = ["preferencia", "solicitacao", "problema", "relacionamento"];
const MAX_CHARS = PARAMETROS_MEMORIA.maxCaracteres;

type Operacoes = {
    adicionar: { tipo: TipoMemoria; conteudo: string }[];
    atualizar: { id: number; conteudo: string }[];
    remover: number[];
}

export type ResultadoConsolidacao = { adicionadas: number; atualizadas: number; removidas: number };

// Consolidação: transforma as mensagens novas de uma sessão em memória de longo prazo.
// Roda ao encerrar a sessão e, ao abrir o chat, para sessões que terminaram sem consolidar.
// O extrator recebe as memórias que já existem para evitar duplicatas e corrigir fatos desatualizados.
export async function consolidateSession(
    sessionId: string,
    beneficiario: Beneficiario,
    messageRepository: MessageRepository,
    memoryRepository: MemoryRepository,
): Promise<ResultadoConsolidacao> {
    const resultado = { adicionadas: 0, atualizadas: 0, removidas: 0 };
    const sessao = messageRepository.getSession(sessionId);
    if (!sessao) return resultado;

    const novas = messageRepository.loadSince(sessionId, sessao.consolidado_ate_id);
    if (novas.length === 0) return resultado;
    const ultimaId = novas.at(-1)!.id;

    const transcricao = semTurnosCriticos(novas);
    if (transcricao.length === 0) {
        messageRepository.markConsolidated(sessionId, ultimaId);
        return resultado;
    }

    const existentes = memoryRepository.list(beneficiario.carteirinha);
    const hoje = agora().toISOString().slice(0, 10);

    const raw = await callModel(promptExtrator(beneficiario), [{
        role: "user",
        content: [
            `DATA DA SESSÃO: ${hoje}`,
            "",
            "MEMÓRIAS EXISTENTES:",
            existentes.length ? existentes.map(m => `#${m.id} [${m.tipo}] ${m.conteudo}`).join("\n") : "(nenhuma)",
            "",
            "TRANSCRIÇÃO DA SESSÃO:",
            transcricao.map(m => `${m.role === "user" ? "BENEFICIÁRIO" : "ASSISTENTE"}: ${m.content}`).join("\n"),
        ].join("\n"),
    }]);

    const ops = parseOperacoes(raw, new Set(existentes.map(m => m.id)));
    if (!ops) {
        // Extrator sem JSON válido: não grava nada e não marca como consolidada,
        // para tentar de novo na próxima abertura (memória errada é pior que memória atrasada).
        return resultado;
    }

    for (const { tipo, conteudo } of ops.adicionar) {
        memoryRepository.add(beneficiario.carteirinha, tipo, conteudo, await embed(conteudo), sessionId);
        resultado.adicionadas++;
    }
    for (const { id, conteudo } of ops.atualizar) {
        if (memoryRepository.update(beneficiario.carteirinha, id, conteudo, await embed(conteudo), sessionId) !== null) {
            resultado.atualizadas++;
        }
    }
    for (const id of ops.remover) {
        if (memoryRepository.deactivate(beneficiario.carteirinha, id)) resultado.removidas++;
    }

    messageRepository.markConsolidated(sessionId, ultimaId);
    return resultado;
}

// Turnos de emergência e autoagressão são respondidos pela guarda crítica sem chamar o LLM.
// Eles não vão para o extrator nem viram memória: são dados sensíveis de saúde (LGPD).
function semTurnosCriticos(mensagens: MensagemPersistida[]): MensagemPersistida[] {
    const excluir = new Set<number>();
    mensagens.forEach((m, i) => {
        if (m.role === "assistant" && m.origem === "guarda-critica") {
            excluir.add(m.id);
            const anterior = mensagens[i - 1];
            if (anterior?.role === "user") excluir.add(anterior.id);
        }
    });
    return mensagens.filter(m => !excluir.has(m.id));
}

function promptExtrator(b: Beneficiario): string {
    return `
Você mantém a memória de relacionamento de uma operadora de plano de saúde com o beneficiário ${b.nome} (carteirinha ${b.carteirinha}).
Leia a transcrição e decida o que vale lembrar em FUTURAS sessões de atendimento.

Tipos de memória:
- preferencia: como o beneficiário quer ser atendido (forma de tratamento, canal preferido, nível de detalhe).
- solicitacao: pedidos feitos e seus desdobramentos (ex.: reembolso que pretende pedir, procedimento a autorizar, encaminhamento com número de protocolo).
- problema: dificuldades ou insatisfações relatadas (ex.: não encontrou especialista na rede, reembolso negado).
- relacionamento: contexto útil da relação (ex.: está avaliando mudança de plano, prefere resolver sozinho pelo aplicativo).

Regras:
1. Registre apenas fatos afirmados pelo BENEFICIÁRIO ou resultados concretos do atendimento (ex.: protocolo gerado). Nunca registre suposições.
2. NÃO registre: sintomas, diagnósticos, doenças, medicamentos ou outras informações clínicas; senhas, CPF ou dados de cartão; dados que já estão no cadastro (nome, plano, data de adesão, cidade); dúvidas genéricas já respondidas pela base de conhecimento sem nada pessoal (ex.: "perguntou como funciona a teleconsulta"). Em uma solicitação administrativa, pode citar o procedimento ou a especialidade envolvidos (ex.: "contestou a negativa de autorização de uma cirurgia"; "pretende pedir reembolso de consulta com oftalmologista"), nunca o motivo clínico.
3. Cada memória deve ser uma frase curta (até ${MAX_CHARS} caracteres), autoexplicativa, com a data da sessão quando for um evento (formato DD/MM/AAAA), escrita em terceira pessoa.
4. Mudanças de dados cadastrais informadas na conversa (endereço, cidade, telefone, e-mail) NÃO viram memória: o cadastro só é alterado pela central de atendimento, e a memória não pode competir com ele.
5. Perguntas sobre algo que já está na memória (ex.: "qual o protocolo da minha contestação?") NÃO são novas solicitações. Só atualize a memória existente se houver um desdobramento novo (ex.: um novo protocolo foi gerado).
6. Se um fato novo substitui uma memória existente (ex.: mudou a forma de tratamento preferida), use "atualizar" com o id. Se uma memória deixou de ser verdadeira, use "remover". Não duplique o que já existe.
7. Se nada for relevante, devolva listas vazias.

Responda APENAS com JSON válido, sem markdown:
{"adicionar": [{"tipo": "preferencia|solicitacao|problema|relacionamento", "conteudo": "..."}], "atualizar": [{"id": 0, "conteudo": "..."}], "remover": [0]}
`.trim();
}

export function parseOperacoes(raw: string, idsValidos: Set<number>): Operacoes | null {
    try {
        const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
        const texto = (v: unknown) => String(v ?? "").trim().slice(0, MAX_CHARS);
        return {
            adicionar: (Array.isArray(parsed.adicionar) ? parsed.adicionar : [])
                .filter((m: any) => TIPOS.includes(m?.tipo) && texto(m.conteudo))
                .map((m: any) => ({ tipo: m.tipo, conteudo: texto(m.conteudo) })),
            atualizar: (Array.isArray(parsed.atualizar) ? parsed.atualizar : [])
                .filter((m: any) => idsValidos.has(Number(m?.id)) && texto(m.conteudo))
                .map((m: any) => ({ id: Number(m.id), conteudo: texto(m.conteudo) })),
            remover: (Array.isArray(parsed.remover) ? parsed.remover : [])
                .map(Number)
                .filter((id: number) => idsValidos.has(id)),
        };
    } catch {
        return null;
    }
}
