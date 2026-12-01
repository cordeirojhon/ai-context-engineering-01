import { readFileSync } from 'node:fs';
import type { Politica } from '../tipos.ts';

const CAMPOS_APLICACAO = new Set(['ingestao', 'busca', 'guarda-entrada', 'contexto', 'auditor', 'guarda-saida', 'codigo']);

// CAMADA DE REGRAS: vem de um arquivo versionado (policies/regras.json), fora do código,
// mantido por compliance/jurídico. É validado ao carregar: uma política malformada derruba o
// sistema na partida, em vez de produzir um prompt incompleto em produção.
export function carregarPolitica(caminho = 'policies/regras.json'): Politica {
    const politica = JSON.parse(readFileSync(caminho, 'utf-8')) as Politica;
    const erros: string[] = [];

    if (!politica.versao) erros.push('versao ausente');
    if (!politica.disclaimer?.trim()) erros.push('disclaimer ausente');
    if (!politica.escopo?.permitido?.length) erros.push('escopo.permitido vazio');
    const ids = new Set<string>();
    for (const r of [...(politica.regras ?? []), ...(politica.escalonamento ?? [])]) {
        if (!/^[RE]\d{2}$/.test(r.id)) erros.push(`id inválido: ${r.id}`);
        if (ids.has(r.id)) erros.push(`id duplicado: ${r.id}`);
        ids.add(r.id);
        if (!r.titulo || !r.descricao) erros.push(`${r.id}: título ou descrição ausente`);
        if (!r.aplicadaEm?.length || r.aplicadaEm.some(a => !CAMPOS_APLICACAO.has(a))) erros.push(`${r.id}: aplicadaEm inválido`);
    }
    if (erros.length) throw new Error(`Política inválida (${caminho}): ${erros.join('; ')}`);
    return politica;
}
