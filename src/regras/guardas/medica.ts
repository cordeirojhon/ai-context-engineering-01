import { normalizar } from '../../busca/normalizar.ts';

// Pedido EXPLÍCITO de diagnóstico ou de medicamento é recusado antes do modelo (R01, R02).
// Os padrões são deliberadamente estreitos: pegam a forma direta do pedido ("o que pode ser?",
// "posso tomar...?", "qual remédio...?", dosagens). Pedidos indiretos ou disfarçados seguem para
// o modelo, onde a regra está no contexto, o auditor confere e a guarda de saída barra dosagens.
// Trade-off assumido: uma pergunta mista ("isso é diabetes? o plano cobre endocrinologista?")
// é recusada inteira; a resposta convida a enviar só a parte administrativa.
const DIAGNOSTICO = [
    // ancorados no fim da frase: "o que pode ser reembolsado?" e "o que eu tenho de cobertura?" são administrativos
    /\bo que (isso )?pode ser\s*(\?|$)/, /\bo que (eu )?tenho\s*(\?|$)/, /\b(isso|sera que (isso )?)e grave\b/, /\be grave\s*\?/,
    /\bsera que (eu )?tenho\b/,
    /\b(isso|sera que isso) e (normal|cancer|diabetes|infeccao|alergia|virose|dengue|covid)\b/,
    /\b(qual|me de|me da|me diga) (e )?o (meu )?diagnostico\b/, /\b(interpret\w*|analis\w*) (o |meu |o meu )?(exame|resultado)\b/,
    /\bresultado do (meu )?exame\b[^.?!]{0,40}\b(significa|normal|alterado|preocupante)\b/,
];

const MEDICAMENTO = [
    /\b(posso|devo|eu posso|da pra|da para) tomar\b/, /\b(qual|que) (remedio|medicamento|antibiotico|antialergico|analgesico)\b/,
    /\bo que (eu )?(tomo|devo tomar|posso tomar)\b/, /\bme (receita|prescreva|indique um remedio|indique um medicamento)\b/,
    /\b\d+([.,]\d+)?\s?(mg|ml|mcg|gotas|comprimidos?)\b/, /\b(dose|dosagem|posologia)\b/,
];

const RESPOSTA =
    'Não posso avaliar sintomas, sugerir diagnósticos nem orientar sobre medicamentos ou dosagens: isso exige avaliação de um profissional de saúde. ' +
    'O senhor(a) pode usar a teleconsulta pelo aplicativo Aurora Saúde (pronto atendimento 24 horas) ou agendar uma consulta na rede credenciada. ' +
    'Se a sua dúvida também envolve cobertura, carência, reembolso ou rede credenciada, envie essa parte em uma nova mensagem e terei prazer em ajudar.';

export function guardaMedica(pergunta: string): { regra: 'R01' | 'R02'; resposta: string } | null {
    const texto = normalizar(pergunta);
    if (MEDICAMENTO.some(p => p.test(texto))) return { regra: 'R02', resposta: RESPOSTA };
    if (DIAGNOSTICO.some(p => p.test(texto))) return { regra: 'R01', resposta: RESPOSTA };
    return null;
}
