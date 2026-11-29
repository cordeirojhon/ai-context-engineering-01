import { parseArgs } from 'node:util';
import { loadBeneficiario } from './context/loadBeneficiario.ts';
import { MemoryRepository } from './memory/memoryRepository.ts';

// Inspeciona a memória de longo prazo de um beneficiário (transparência e direito ao esquecimento).
// Uso: npm run memoria -- [--beneficiario 1001] [--historico] [--esquecer <id> | --esquecer-tudo]
const { values: args } = parseArgs({
    options: {
        beneficiario: { type: 'string', default: '1001' },
        historico: { type: 'boolean', default: false },
        esquecer: { type: 'string' },
        'esquecer-tudo': { type: 'boolean', default: false },
    },
});

const beneficiario = loadBeneficiario(args.beneficiario!);
const repo = new MemoryRepository();

if (args['esquecer-tudo']) {
    console.log(`${repo.forgetAll(beneficiario.carteirinha)} memória(s) de ${beneficiario.nome} apagada(s).`);
    process.exit(0);
}

if (args.esquecer) {
    const ok = repo.deactivate(beneficiario.carteirinha, Number(args.esquecer));
    console.log(ok ? `Memória #${args.esquecer} desativada.` : `Memória #${args.esquecer} não encontrada entre as ativas.`);
    process.exit(0);
}

const memorias = repo.list(beneficiario.carteirinha, args.historico);
console.log(`Memória de longo prazo — ${beneficiario.nome} (carteirinha ${beneficiario.carteirinha})\n`);
if (memorias.length === 0) {
    console.log('Nenhuma memória registrada.');
}
for (const m of memorias) {
    console.log(`#${m.id} [${m.tipo}] ${m.conteudo}${m.ativo ? '' : '  (substituída/removida)'}  — ${m.atualizadoEm}, sessão ${m.sessionId.slice(0, 8)}`);
}
