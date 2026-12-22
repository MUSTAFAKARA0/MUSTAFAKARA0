/**
 * M-01 · Ofisin girdiği dış bağlantılar (sosyal medya) için güvenli href.
 *
 * Yalnız http:// ve https:// adresleri bağlantı olur. "javascript:", "data:", "vbscript:", şemasız ya da protokole göre
 * (//alan) adresler, boşluk / denetim karakteri ya da HTML ayıracı içeren değerler bağlantıya dönüşmez: null döner ve
 * çağıran bağlantıyı HİÇ göstermez. Kayıt yerindeki doğrulama (form, sunucu, veritabanı tetikleyicisi) atlansa ya da
 * veritabanında eski bir değer kalsa bile ziyaretçiye yalnız bu kuraldan geçen adres basılır.
 *
 * Veritabanı kuralı (supabase/pending/20270614000002_social_url_scheme.sql) aynı izin listesini uygular.
 */
// "//" sonrası ilk karakter ana makinedir ("/", "?", "#" olamaz). Denetim karakterleri C0, DEL ve C1 (\u0080-\u009f);
// \s Unicode boşluklarını da kapsar. Veritabanı düzenli ifadesiyle aynı izin listesi; buna ek olarak adres URL olarak
// ayrıştırılamıyorsa (ör. "https://%zz") bağlantı gösterilmez — fark yalnız "gösterme" yönündedir.
const SAFE_EXTERNAL = /^https?:\/\/[^/?#\s<>"'`\\\u0000-\u001f\u007f-\u009f][^\s<>"'`\\\u0000-\u001f\u007f-\u009f]*$/i;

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

/**
 * Sosyal bağlantı formlarının ortak kuralı: yayında gösterilecek adresin AYNISI ve yalnız https. Form bundan gevşek olursa
 * bağlantı kaydedilir gibi görünüp sunucuda yanıltıcı mesajla reddedilir ya da sitede hiç görünmez.
 */
export const isFormSocialUrl = (v: string): boolean => /^https:\/\//i.test(v) && safeExternalHref(v) === v;
export const FORM_SOCIAL_URL_MESSAGE = 'Bağlantı https:// ile başlayan geçerli bir adres olmalıdır; boşluk, tırnak ve < > \\ işaretleri kullanılamaz.';

/** Hata iletisinde alanın adı (form yalnız bildirim gösterirken hangi bağlantının hatalı olduğu anlaşılsın) */
export const SOCIAL_URL_LABELS: Record<string, string> = {
  instagram_url: 'Instagram',
  facebook_url: 'Facebook',
  x_url: 'X',
  youtube_url: 'YouTube',
  linkedin_url: 'LinkedIn',
  tiktok_url: 'TikTok',
};

/** Ofis ayarlarındaki sosyal medya sütunları (veritabanı tetikleyicisiyle aynı liste) */
export const SOCIAL_URL_FIELDS = ['instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url'] as const;
