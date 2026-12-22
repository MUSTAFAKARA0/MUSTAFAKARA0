/**
 * Türkçe metin araması için desen (PostgREST `imatch` / Postgres `~*`).
 *
 * Neden: ILIKE büyük/küçük harf eşlemesi veritabanı harmanlamasına (en-US) bağlıdır; İ↔i ve I↔ı çiftleri eşleşmez. "ilknur" yazan
 * kullanıcı "İlknur"u, "ışıl" yazan "Işıl"ı bulamıyordu. Aynı desen Türkçe klavye kullanılmadan yazılan adı da bulur
 * ("caglar" → "Çağlar"). Şema değişikliği ve yeni indeks gerektirmez (bu sütunlarda metin arama indeksi zaten yoktur).
 */
const LETTERS = ['iıİI', 'cçCÇ', 'gğGĞ', 'oöOÖ', 'sşSŞ', 'uüUÜ', 'aâAÂ'];
const CLASS = new Map(LETTERS.flatMap((set) => [...set].map((ch) => [ch, `[${set}]`] as const)));

/**
 * Metni düzenli ifadeye çevirir. Harf, rakam ve boşluk dışındaki her karakter köşeli paranteze alınır: desen sözdizimi olarak
 * yorumlanamaz, ters bölü de gerekmez (PostgREST or() içinde ayrıca kaçış istemez). `^ \ ] [` düşürülür.
 */
export function turkishPattern(term: string): string {
  return [...term.normalize('NFC')]
    .map((ch) => CLASS.get(ch) ?? (/[\p{L}\p{N}\s]/u.test(ch) ? ch : /[\^\\[\]]/.test(ch) ? '' : `[${ch}]`))
    .join('');
}

/** or() içinde kullanılacak koşul: `sütun.imatch."desen"` */
export function turkishMatch(column: string, term: string): string {
  return `${column}.imatch."${turkishPattern(term.replace(/["\\]/g, ' '))}"`;
}
