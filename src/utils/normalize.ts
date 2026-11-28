// Minúsculas e sem acentos: deixa as comparações por palavra-chave mais robustas.
export function normalize(text: string): string {
    return text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "");
}
