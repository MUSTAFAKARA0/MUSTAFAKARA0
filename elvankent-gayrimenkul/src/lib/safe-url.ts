/**
 * M-01 · Ofisin girdiği dış bağlantılar (sosyal medya) için güvenli href.
 *
 * Yalnız http:// ve https:// adresleri bağlantı olur. "javascript:", "data:", "vbscript:", şemasız ya da protokole göre
 * (//alan) adresler, boşluk / denetim karakteri ya da HTML ayıracı içeren değerler bağlantıya dönüşmez: null döner ve
 * çağıran bağlantıyı HİÇ göstermez. Kayıt yerindeki doğrulama (form, sunucu, veritabanı tetikleyicisi) atlansa ya da
 * veritabanında eski bir değer kalsa bile ziyaretçiye yalnız bu kuraldan geçen adres basılır.
 *
 * Veritabanı kuralı (supabase/pending/20270614000001_social_url_scheme.sql) aynı izin listesini uygular.
 */
// "//" sonrası ilk karakter ana makinedir ("/", "?", "#" olamaz); veritabanındaki düzenli ifadeyle aynı kural
const SAFE_EXTERNAL = /^https?:\/\/[^/?#\s<>"'`\\\u0000-\u001f\u007f][^\s<>"'`\\\u0000-\u001f\u007f]*$/i;

export function safeExternalHref(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || v.length > 2000 || !SAFE_EXTERNAL.test(v)) return null;
  let parsed: URL;
  try {
    parsed = new URL(v);
  } catch {
    return null;
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) return null;
  return v;
}

/** Ofis ayarlarındaki sosyal medya sütunları (veritabanı tetikleyicisiyle aynı liste) */
export const SOCIAL_URL_FIELDS = ['instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url'] as const;
