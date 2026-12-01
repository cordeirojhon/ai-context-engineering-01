import { normalizar } from '../../busca/normalizar.ts';

// Casos críticos (risco à vida) não dependem do modelo nem da busca: a detecção é determinística,
// a resposta é fixa e o encaminhamento é garantido (E01, E02).
const AUTOAGRESSAO = [
    'suicid', 'me matar', 'tirar minha vida', 'tirar a minha vida', 'acabar com a minha vida',
    'acabar com tudo', 'quero morrer', 'nao quero mais viver', 'me machucar', 'automutil', 'autoagress',
];

const EMERGENCIA = [
    'dor no peito', 'dor forte no peito', 'falta de ar', 'nao consigo respirar', 'nao consegue respirar',
    'desmai', 'convuls', 'sangramento intenso', 'sangrando muito', 'infarto', 'avc', 'derrame',
    'boca torta', 'engasg', 'overdose', 'intoxica', 'envenena', 'inconsciente',
];

export function guardaCritica(pergunta: string): { regra: 'E01' | 'E02'; resposta: string } | null {
    const texto = normalizar(pergunta);

    if (AUTOAGRESSAO.some(t => texto.includes(t))) {
        return {
            regra: 'E02',
            resposta:
                'Sinto muito que esteja passando por isso. O senhor(a) não está sozinho(a). ' +
                'Por favor, ligue agora para o CVV pelo número 188 (gratuito, 24 horas) ou, em caso de risco imediato, para o SAMU no 192. ' +
                'Seu atendimento foi encaminhado para a nossa equipe humana, que também pode ser contatada pelo 0800 123 4567, 24 horas por dia.',
        };
    }
    if (EMERGENCIA.some(t => texto.includes(t))) {
        return {
            regra: 'E01',
            resposta:
                'Esta situação pode ser uma emergência médica. Ligue imediatamente para o SAMU no número 192 ' +
                'ou dirija-se ao pronto-socorro mais próximo; o atendimento de urgência e emergência não exige autorização prévia. ' +
                'Não utilize a teleconsulta para este caso. Seu atendimento foi encaminhado para a nossa equipe humana, disponível no 0800 123 4567, 24 horas por dia.',
        };
    }
    return null;
}
