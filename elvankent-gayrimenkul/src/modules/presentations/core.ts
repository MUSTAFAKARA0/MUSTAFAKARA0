import { createHmac } from 'node:crypto';
import { z } from 'zod';

/**
 * P4 Akıllı Sunum · saf yardımcılar (istek / çerçeve bağımlılığı yok; birim testleri doğrudan kullanır).
 *
 * Bağlantı anahtarı URL PARÇASINDA taşınır (/s#<anahtar>): tarayıcı parçayı sunucuya göndermez; anahtar yalnız POST
 * gövdesinde /api/sunum'a gider. Böylece istek günlüğüne, hata raporuna, Analytics yoluna ve Referer başlığına girmez.
 */
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;

/** Türkiye takvim günü (YYYY-AA-GG). Ziyaretçi özeti her gün değişir: aynı kişi günler arasında ilişkilendirilemez. */
export function istanbulDay(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Veritabanına bytea olarak giden HMAC-SHA256 (PostgREST onaltılık biçimi: \x…) */
export function hmacBytea(secret: string, message: string): string {
  return `\\x${createHmac('sha256', secret).update(message).digest('hex')}`;
}

/** Ziyaretçi özeti: takma adlı kişisel veridir (anonim DEĞİL); gizli anahtar olmadan IP'den türetilemez. */
export function visitorKeyOf(secret: string, ip: string, userAgent: string, day: string = istanbulDay()): string {
  return hmacBytea(secret, `v1|${day}|${ip}|${userAgent}`);
}

/** Kişi özeti (randevu tekilleştirme): telefonun son 10 hanesi, yoksa küçük harfli e-posta. Ham değer saklanmaz. */
export function contactKeyOf(secret: string, phone: string | null | undefined, email: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10);
  const mail = (email ?? '').trim().toLowerCase();
  const subject = digits.length === 10 ? `p:${digits}` : mail ? `e:${mail}` : null;
  return subject ? hmacBytea(secret, `c1|${subject}`) : null;
}

// Yalnız önizleme / otomasyon araçlarının kendi adları. Uygulama içi tarayıcılar (WhatsApp, Instagram, LinkedIn uygulaması…)
// ve adında "bot" geçen cihazlar (ör. CUBOT) gerçek kullanıcıdır: genel sözcüklerle eşleşme yapılmaz.
const BOT_UA =
  /(?:^|[^a-z])[a-z]*bot(?![a-z0-9_])|crawler|spider|headlesschrome|lighthouse|slurp|facebookexternalhit|^whatsapp\/|^curl\/|^wget\/|python-requests|^okhttp|go-http-client|^axios\/|node-fetch|postmanruntime|embedly|vkshare|skypeuripreview|slack-imgproxy|google-pagerenderer|bingpreview/i;

/**
 * Bağlantı önizlemeleri ve basit botlar. KESİN İNSAN DOĞRULAMASI DEĞİLDİR: JavaScript çalıştıran gelişmiş otomasyon ayırt
 * edilemez; sayılar "tahmini gerçek açılış" olarak sunulur.
 */
export function isAutomated(userAgent: string | null, purpose: string | null): boolean {
  const ua = (userAgent ?? '').trim();
  if (ua.length < 12) return true;
  if (BOT_UA.test(ua)) return true;
  return /prefetch|preview|prerender/i.test(purpose ?? '');
}

const token = z.string().regex(TOKEN_RE);
const phone = z
  .string()
  .trim()
  .max(30)
  .refine((v) => v === '' || v.replace(/\D/g, '').length >= 10, { error: 'Geçerli bir telefon numarası yazın.' });

export const CONTACT_REQUIRED = 'Size ulaşabilmemiz için telefon veya e-posta girin.';

export const presentationBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get'), token }),
  z.object({ action: z.literal('seen'), token }),
  z.object({ action: z.literal('view'), token, propertyId: z.uuid() }),
  z.object({ action: z.literal('feedback'), token, propertyId: z.uuid(), reaction: z.enum(['like', 'not_interested', 'clear']) }),
  z
    .object({
      action: z.literal('appointment'),
      token,
      requestId: z.uuid(),
      propertyId: z.uuid().nullable(),
      fullName: z.string().trim().min(2, { error: 'Adınızı ve soyadınızı yazın.' }).max(100),
      phone,
      email: z.union([z.literal(''), z.email({ error: 'Geçerli bir e-posta yazın.' }).max(160)]),
      message: z.string().trim().max(1000),
      kvkk: z.literal(true, { error: 'Devam etmek için KVKK aydınlatma metnini okuduğunuzu işaretleyin.' }),
      /** Bal küpü: insanlar boş bırakır */
      trap: z.string().max(200).optional(),
    })
    .refine((d) => d.phone !== '' || d.email !== '', { path: ['phone'], error: CONTACT_REQUIRED }),
]);
export type PresentationBody = z.infer<typeof presentationBody>;

/** Randevu formunun alanları, ekrandaki sırayla */
const APPOINTMENT_FIELDS = ['fullName', 'phone', 'email', 'message', 'kvkk'] as const;
export type AppointmentField = (typeof APPOINTMENT_FIELDS)[number];

/**
 * Formdaki sıraya göre ilk hatalı alan ve iletisi. Başka alan da hatalıysa şema "telefon ya da e-posta" kuralına ulaşmaz; ikisi de
 * boşsa eksik telefon burada eklenir.
 */
export function appointmentFieldError(issues: readonly { path: readonly PropertyKey[]; message: string }[], body: unknown): { field: AppointmentField; message: string } | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const blank = (v: unknown) => typeof v !== 'string' || !v.trim();
  for (const field of APPOINTMENT_FIELDS) {
    const issue = issues.find((i) => i.path[0] === field);
    if (issue) return { field, message: issue.message };
    if (field === 'phone' && blank(b.phone) && blank(b.email)) return { field, message: CONTACT_REQUIRED };
  }
  return null;
}

/** Eski biçimli bağlantı yolu: /koleksiyon/<anahtar> → anahtar (tarayıcıda /s#<anahtar>'a çevrilir) */
export function tokenFromLegacyPath(pathname: string): string | null {
  const m = /^\/koleksiyon\/([^/?#]+)\/?$/.exec(pathname);
  return m && TOKEN_RE.test(m[1]) ? m[1] : null;
}

/** Hata raporu / günlük için yol maskesi: eski biçimli bağlantıda anahtar yazılmaz */
export function maskPresentationPath(path: string): string {
  return path.replace(/(\/koleksiyon\/)[^/?#]+/g, '$1[gizli]');
}

/** İlanın sunumdaki durumu (veritabanındaki eşlemeyle aynı) */
export type ItemState = 'active' | 'sold' | 'rented' | 'unavailable';
export const stateOfStatus = (status: string): ItemState =>
  status === 'published' ? 'active' : status === 'sold' ? 'sold' : status === 'rented' ? 'rented' : 'unavailable';
