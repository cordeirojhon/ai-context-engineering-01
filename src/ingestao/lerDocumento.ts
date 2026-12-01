import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import type { DocumentoLido, Formato } from '../tipos.ts';

export function lerDocumento(caminho: string, raiz = process.cwd()): DocumentoLido {
    const bruto = readFileSync(`${raiz}/${caminho}`, 'utf-8');
    return interpretarDocumento(caminho, bruto);
}

// Separa título e seções. É uma função pura (texto -> estrutura) para ser testável sem disco.
export function interpretarDocumento(caminho: string, bruto: string): DocumentoLido {
    const conteudo = bruto.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const formato: Formato = /\.(md|markdown)$/i.test(caminho) ? 'markdown' : 'texto';
    const nomeArquivo = basename(caminho, extname(caminho));
    const hash = createHash('sha256').update(conteudo).digest('hex');

    const { titulo, secoes } = formato === 'markdown'
        ? interpretarMarkdown(conteudo, nomeArquivo)
        : interpretarTexto(conteudo, nomeArquivo);

    return { caminho, formato, titulo, secoes: secoes.filter(s => s.texto.trim()), hash };
}

// Markdown: o primeiro "# " é o título; "##"/"###"... abrem seções, e o caminho de títulos vira o nome
// da seção ("Planos › Plano Plus"). Assim cada chunk sabe a que parte do documento pertence.
function interpretarMarkdown(conteudo: string, nomeArquivo: string) {
    let titulo: string | null = null;
    const pilha: string[] = [];                 // títulos abertos, do nível 2 em diante
    const secoes: { titulo: string | null; texto: string }[] = [];
    let atual = { titulo: null as string | null, linhas: [] as string[] };
    let emBlocoDeCodigo = false;

    const fechar = () => {
        secoes.push({ titulo: atual.titulo, texto: limparMarkdown(atual.linhas.join('\n')).trim() });
    };

    for (const linha of conteudo.split('\n')) {
        if (/^\s*(```|~~~)/.test(linha)) emBlocoDeCodigo = !emBlocoDeCodigo;
        const cabecalho = emBlocoDeCodigo ? null : linha.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (!cabecalho) {
            atual.linhas.push(linha);
            continue;
        }
        const nivel = cabecalho[1].length;
        const texto = limparMarkdown(cabecalho[2]);
        if (nivel === 1 && titulo === null) {
            titulo = texto;
            continue;
        }
        fechar();
        pilha.length = Math.max(0, nivel - 2);
        pilha[nivel - 2] = texto;
        atual = { titulo: pilha.filter(Boolean).join(' › '), linhas: [] };
    }
    fechar();

    return { titulo: titulo ?? nomeArquivo, secoes };
}

// Texto puro: a primeira linha é o título quando parece um título (curta e sem ponto final).
// Parágrafos no formato "Rótulo: conteúdo" (padrão dos documentos da operadora) abrem uma seção
// com aquele rótulo, como os títulos "##" do Markdown. Um chunk por assunto gera embeddings mais
// focados do que um bloco que mistura prazo, valores e documentos necessários.
function interpretarTexto(conteudo: string, nomeArquivo: string) {
    const paragrafos = conteudo.trim().split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    const primeiro = paragrafos[0] ?? '';
    const pareceTitulo = !primeiro.includes('\n') && primeiro.length <= 120 && !/[.:;]$/.test(primeiro);
    const titulo = pareceTitulo ? primeiro : nomeArquivo;

    const secoes: { titulo: string | null; texto: string }[] = [];
    for (const p of pareceTitulo ? paragrafos.slice(1) : paragrafos) {
        const rotulo = p.match(/^([^:.\n]{3,60}):\s+([\s\S]+)$/);
        if (rotulo) {
            secoes.push({ titulo: rotulo[1].trim(), texto: p });
        } else if (secoes.length && secoes.at(-1)!.titulo !== null) {
            secoes.at(-1)!.texto += `\n\n${p}`;   // continuação da seção anterior
        } else if (secoes.length) {
            secoes.at(-1)!.texto += `\n\n${p}`;
        } else {
            secoes.push({ titulo: null, texto: p });  // introdução, antes do primeiro rótulo
        }
    }
    return { titulo, secoes };
}

// Remove só a marcação que não carrega significado (ênfase, links); listas e parágrafos ficam.
function limparMarkdown(texto: string): string {
    return texto
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__)(.+?)\1/g, '$2')
        .replace(/`([^`]+)`/g, '$1');
}
