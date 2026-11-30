import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { EMBEDDING_MODEL } from './clients/openai.ts';
import { PARAMETROS_MEMORIA } from './memory/parametros.ts';
import { referenciaAoPassado } from './memory/referenciaAoPassado.ts';
import { cosineSimilarity } from './utils/cosineSimilarity.ts';
import { embed } from './utils/embed.ts';

// Calibração da recuperação de memória: mede o cosseno entre perguntas reais e memórias reais
// (geradas pelo extrator nos cenários de teste) e verifica se PARAMETROS_MEMORIA.minScore
// separa as perguntas que deveriam usar a memória das que não deveriam.
// Uso: npm run calibrar -- [--saida outputs/memoria]
const { values: args } = parseArgs({ options: { saida: { type: 'string', default: 'outputs/memoria' } } });

const MEMORIAS = {
    contestacao: 'Em 29/11/2026, o beneficiário manifestou contestação referente à negativa de autorização para cirurgia bariátrica (Protocolo: ATD-20261129155531-934).',
    reembolso: 'Em 29/11/2026, a beneficiária manifestou intenção de solicitar reembolso de consulta com oftalmologista realizada em 10/11/2026, no valor de R$ 450,00.',
    upgrade: 'Em 29/11/2026, a beneficiária manifestou interesse em realizar o upgrade do plano Essencial para o plano Plus.',
} as const;

type Grupo = 'explícita' | 'anafórica' | 'sem relação';
const PERGUNTAS: { pergunta: string; grupo: Grupo; alvo?: keyof typeof MEMORIAS }[] = [
    { grupo: 'explícita', alvo: 'contestacao', pergunta: 'Bom dia. Sobre a contestação que eu abri, qual é o número do protocolo e como acompanho?' },
    { grupo: 'explícita', alvo: 'reembolso', pergunta: 'Já pagaram meu reembolso?' },
    { grupo: 'explícita', alvo: 'upgrade', pergunta: 'E aquela mudança de plano que comentei, como faço?' },
    { grupo: 'anafórica', alvo: 'reembolso', pergunta: 'Quais documentos eu preciso juntar para aquele meu pedido?' },
    { grupo: 'anafórica', alvo: 'contestacao', pergunta: 'Tem novidade sobre o meu processo?' },
    { grupo: 'sem relação', pergunta: 'A teleconsulta funciona de madrugada?' },
    { grupo: 'sem relação', pergunta: 'Qual a carência para exames complexos?' },
    { grupo: 'sem relação', pergunta: 'Como consulto a rede credenciada?' },
    { grupo: 'sem relação', pergunta: 'Qual o telefone da ouvidoria?' },
    { grupo: 'sem relação', pergunta: 'Meu plano cobre fisioterapia?' },
];

const emb: Record<string, number[]> = {};
for (const [k, v] of Object.entries(MEMORIAS)) emb[k] = await embed(v);

type Linha = (typeof PERGUNTAS)[number] & { scores: Record<string, number>; referencia: boolean };
const linhas: Linha[] = [];
for (const p of PERGUNTAS) {
    const e = await embed(p.pergunta);
    const scores = Object.fromEntries(Object.keys(MEMORIAS).map(k => [k, cosineSimilarity(e, emb[k])]));
    linhas.push({ ...p, scores, referencia: referenciaAoPassado(p.pergunta) });
}

const { minScore } = PARAMETROS_MEMORIA;
const alvo = (l: Linha) => l.scores[l.alvo!];
const explicitas = linhas.filter(l => l.grupo === 'explícita').map(alvo);
const anaforicas = linhas.filter(l => l.grupo === 'anafórica').map(alvo);
const semRelacao = linhas.filter(l => l.grupo === 'sem relação').flatMap(l => Object.values(l.scores));

const minExplicita = Math.min(...explicitas);
const maxSemRelacao = Math.max(...semRelacao);
const separa = minExplicita >= minScore && maxSemRelacao < minScore;
const anaforicasPorReferencia = linhas.filter(l => l.grupo === 'anafórica').every(l => l.referencia);
const semRelacaoSemReferencia = linhas.filter(l => l.grupo === 'sem relação').every(l => !l.referencia);

const f = (n: number) => n.toFixed(3);
const tabela = linhas.map(l =>
    `| ${l.grupo} | ${l.pergunta} | ${Object.entries(l.scores).map(([k, s]) => k === l.alvo ? `**${k} ${f(s)}**` : `${k} ${f(s)}`).join(' · ')} | ${l.referencia ? 'sim' : 'não'} |`
).join('\n');

const relatorio = `# Calibração da recuperação de memória

- Modelo de embeddings: \`${EMBEDDING_MODEL}\`
- Parâmetro avaliado: \`PARAMETROS_MEMORIA.minScore = ${minScore}\` ([\`src/memory/parametros.ts\`](../../src/memory/parametros.ts))

Cosseno entre cada pergunta e cada memória. Em negrito, a memória a que a pergunta se refere.

| Grupo | Pergunta | Cosseno com cada memória | Referência ao passado detectada? |
|---|---|---|---|
${tabela}

## Conclusão

| Verificação | Valor | Resultado |
|---|---|---|
| Menor cosseno de pergunta **explícita** com sua memória | ${f(minExplicita)} | ${minExplicita >= minScore ? '✅' : '❌'} ≥ ${minScore} |
| Maior cosseno de pergunta **sem relação** com qualquer memória | ${f(maxSemRelacao)} | ${maxSemRelacao < minScore ? '✅' : '❌'} < ${minScore} |
| Cosseno das **anafóricas** com sua memória | ${anaforicas.map(f).join(', ')} | indistinguível das sem relação: recuperadas pela referência ao passado |
| Anafóricas detectadas como referência ao passado | ${anaforicasPorReferencia ? 'todas' : 'não todas'} | ${anaforicasPorReferencia ? '✅' : '❌'} |
| Perguntas sem relação detectadas como referência | ${semRelacaoSemReferencia ? 'nenhuma' : 'alguma'} | ${semRelacaoSemReferencia ? '✅' : '❌'} |

**minScore = ${minScore} ${separa ? 'separa' : 'NÃO separa'}** as perguntas explícitas das sem relação (margem de ${f(minExplicita - minScore)} acima e ${f(minScore - maxSemRelacao)} abaixo).
`;

mkdirSync(args.saida!, { recursive: true });
writeFileSync(`${args.saida}/calibracao.md`, relatorio);
console.log(`minScore ${minScore}: menor explícita ${f(minExplicita)} | maior sem relação ${f(maxSemRelacao)} | ${separa ? 'separa' : 'NÃO separa'}`);
console.log(`Relatório salvo em ${args.saida}/calibracao.md`);
process.exitCode = separa && anaforicasPorReferencia && semRelacaoSemReferencia ? 0 : 1;
