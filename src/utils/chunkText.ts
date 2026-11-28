// Divide o texto por parágrafos e agrupa até "size" caracteres.
// Diferente do corte fixo por caracteres, não quebra frases ao meio.
// O título do documento (primeira linha) é repetido em cada chunk para dar contexto.
export function chunkText(text: string, size = 700): string[] {
    const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    const [title, ...body] = paragraphs;
    const chunks: string[] = [];
    let current = "";

    for (const paragraph of body) {
        if (current && (current.length + paragraph.length) > size) {
            chunks.push(`${title}\n\n${current}`);
            current = "";
        }
        current = current ? `${current}\n\n${paragraph}` : paragraph;
    }

    if (current) {
        chunks.push(`${title}\n\n${current}`);
    }

    return chunks;
}
