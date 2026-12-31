/**
 * Content Security Policy. Next.js hidrasyonu için satır içi script'lere izin verilir; dış kaynaklar
 * yalnızca Supabase (veri, görseller ve büyük dosya yüklemeleri için doğrudan depolama adresi) ile
 * sınırlıdır. Harita döşemeleri /api/tiles üzerinden aynı kaynaktan (self) sunulur.
 *
 * `supabaseOrigins` uygulamanın kendi adresleridir (ana adres + türetilmiş ya da açık depolama adresi).
 * `supabaseWildcard` (https://*.supabase.co) başka Supabase projelerine de bağlantıya izin verir; D-15 (1) kararıyla
 * (24.11.2026) production'da kapalıdır (next.config.ts). Seçenek geri dönüş için tutulur. Bu modül başka modül içe aktarmaz (next.config da yükler).
 *
 * Çerçeve (frame-src) yalnız ilan videosu ve sanal turun gömme adreslerine açıktır; ziyaretçi tıklamadan hiçbirine istek gitmez
 * (components/property/listing-embeds.tsx).
 */
export const EMBED_ORIGINS = {
  youtube: 'https://www.youtube-nocookie.com',
  vimeo: 'https://player.vimeo.com',
  matterport: 'https://my.matterport.com',
} as const;

export interface CspOptions {
  supabaseOrigins: ReadonlyArray<string>;
  supabaseWildcard: boolean;
  development: boolean;
}

export function contentSecurityPolicy({ supabaseOrigins, supabaseWildcard, development }: CspOptions): string {
  const supabase = [...(supabaseWildcard ? ['https://*.supabase.co'] : []), ...new Set(supabaseOrigins)].join(' ');
  return [
    "default-src 'self'",
    `img-src 'self' data: blob: ${supabase}`.trim(),
    "script-src 'self' 'unsafe-inline'" + (development ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `connect-src 'self' ${supabase}`.trim(),
    `frame-src 'self' ${Object.values(EMBED_ORIGINS).join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}
