/** Düz metin özet (meta açıklama, kart metni) */
export function markdownToPlainText(source: string, max = 200): string {
  const text = source
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/[*_]([^*_]+)[*_]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^[-*>]\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max
    ? `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`
    : text;
}
