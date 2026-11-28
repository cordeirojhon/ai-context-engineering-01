import { parseArgs } from 'node:util';
import { MessageRepository } from './messageRepository.ts';

// Consulta a trilha de auditoria da autocrítica gravada pelo chatbot.
// Uso: npm run auditoria -- [--todas] [--limite 10]
const { values: args } = parseArgs({
    options: {
        todas: { type: 'boolean', default: false },
        limite: { type: 'string', default: '10' },
    },
});

const registros = new MessageRepository().listCritiques({
    limit: Number(args.limite),
    somenteReprovadas: !args.todas,
});

if (registros.length === 0) {
    console.log(args.todas ? 'Nenhuma crítica registrada ainda.' : 'Nenhuma resposta reescrita pela autocrítica. Use --todas para ver também as aprovadas.');
}

for (const r of registros) {
    const critica = JSON.parse(r.critica_json);
    console.log(`\n[${r.created_at}] sessão ${r.session_id} | ${r.aprovado ? 'APROVADA' : 'REESCRITA'}`);
    console.log(`Pergunta: ${r.pergunta}`);
    console.log(`Crítica:  ${r.critica_json}`);
    if (!r.aprovado) {
        console.log(`Rascunho reprovado (${critica.violacoes.join(', ') || 'sem código'}):\n  ${r.rascunho.replace(/\n/g, '\n  ')}`);
        console.log(`Resposta final:\n  ${r.resposta_final.replace(/\n/g, '\n  ')}`);
    }
}
