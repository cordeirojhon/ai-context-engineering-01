// Minúsculas e sem acentos: deixa as comparações por palavra-chave e os padrões das guardas mais robustos.
export function normalizar(texto: string): string {
    return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
