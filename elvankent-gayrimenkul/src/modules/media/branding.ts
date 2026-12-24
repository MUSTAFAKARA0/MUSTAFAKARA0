import 'server-only';
import sharp, { type Metadata, type Sharp } from 'sharp';
import { sniffImageContainer } from '@/modules/media/processing';
import { etiketHaritasi, trCevirici, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';
import { MARKA_GORSELI } from '@/i18n/tr/panel/marka-gorseli';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { SVG_LOGO_BOX } from '@/lib/svg-logo';
import type { Permission } from '@/platform/auth/permissions';

// Kütüphane önbelleği kapalı (bkz. processing.ts)
sharp.cache(false);

/** Tek bir çıktı için işlem süresi sınırı (yükleme uçlarının işlev sınırı 30 sn; en çok iki deneme yapılır) */
const PIPELINE_TIMEOUT_SECONDS = 12;

/**
 * Marka görselleri (logo, favicon, ana sayfa görseli, paylaşım görseli).
 * Yüklenen dosyanın GERÇEK türü sunucuda doğrulanır. SVG sunucuya kabul edilmez: logo ve site simgesinde seçilen SVG,
 * yükleme ekranında tarayıcıda PNG'ye dönüştürülür (src/lib/svg-logo.ts). Çözücüye yalnız JPEG, PNG, WebP ve AVIF ulaşır.
 * Çıktı her zaman sunucuda yeniden kodlanır → EXIF/GPS ve gömülü içerik temizlenir. Dosyalar `branding` kovasında
 * organizations/{org}/branding/{tür}-{rastgele}.{png|jpg} yoluna yazılır.
 */
export type BrandingKind = 'logo' | 'logo_mobile' | 'favicon' | 'hero' | 'og';

export const BRANDING_KINDS: readonly BrandingKind[] = ['logo', 'logo_mobile', 'favicon', 'hero', 'og'];

export const BRANDING_COLUMN = {
  logo: 'logo_url',
  logo_mobile: 'logo_mobile_url',
  favicon: 'favicon_url',
  hero: 'hero_image_url',
  og: 'og_image_url',
} as const satisfies Record<BrandingKind, string>;

/** Paylaşım görseli SEO yetkisiyle, diğerleri şirket ayarları yetkisiyle yönetilir */
export const BRANDING_PERMISSION: Record<BrandingKind, Permission> = {
  logo: 'settings.manage',
  logo_mobile: 'settings.manage',
  favicon: 'settings.manage',
  hero: 'settings.manage',
  og: 'seo.manage',
};

/** Türkçe ad (işlem kaydı ve konsol); ekrandaki ad: `t(`gorsel.${kind}`)` */
export const BRANDING_LABEL: Record<BrandingKind, string> = etiketHaritasi(SITE_ISLEM, 'gorsel');

/** Yükleme üst sınırı (dönüştürme öncesi). Çıktı kovanın 2 MB sınırının altında tutulur. */
export const BRANDING_MAX_INPUT_BYTES = 15 * 1024 * 1024;
const OUTPUT_LIMIT = 2 * 1024 * 1024;

const MIN_SIZE: Record<BrandingKind, { width: number; height: number }> = {
  logo: { width: 120, height: 40 },
  logo_mobile: { width: 80, height: 30 },
  favicon: { width: 64, height: 64 },
  hero: { width: 1280, height: 600 },
  og: { width: 600, height: 315 },
};

type Cevir = <D extends Sozluk>(m: Modul<D>) => T<D>;
/** `message` Türkçedir; kullanıcının dilindeki ileti: `error.ileti(cevir)` */
export class BrandingError extends Error {
  readonly ileti: (cevir: Cevir) => string;
  constructor(ileti: (cevir: Cevir) => string) {
    super(ileti(trCevirici));
    this.ileti = ileti;
  }
}

export interface BrandingOutput {
  buffer: Buffer;
  contentType: 'image/png' | 'image/jpeg';
  ext: 'png' | 'jpg';
  width: number;
  height: number;
}

export async function processBranding(kind: BrandingKind, input: Buffer): Promise<BrandingOutput> {
  // İmza denetimi çözücüden ÖNCE: SVG / XML ve diğer biçimler hiç ayrıştırılmaz
  const container = sniffImageContainer(input);
  if (container === 'svg') {
    throw new BrandingError((cevir) => (kind in SVG_LOGO_BOX ? cevir(SITE_ISLEM)('svgDogrudan') : cevir(MARKA_GORSELI)('svgYalnizLogo')));
  }
  if (!container) throw new BrandingError((cevir) => cevir(SITE_ISLEM)('dosyaBozuk'));
  if (container === 'gif' || container === 'tiff') throw new BrandingError((cevir) => cevir(SITE_ISLEM)('dosyaTuru'));
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 60_000_000, failOn: 'error' }).metadata();
  } catch {
    throw new BrandingError((cevir) => cevir(SITE_ISLEM)('dosyaBozuk'));
  }
  const format = meta.format === 'heif' ? (meta.compression === 'av1' ? 'avif' : 'heif') : meta.format;
  if (!format || !['jpeg', 'png', 'webp', 'avif'].includes(format)) {
    throw new BrandingError((cevir) => cevir(SITE_ISLEM)('dosyaTuru'));
  }
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = (rotated ? meta.height : meta.width) ?? 0;
  const height = (rotated ? meta.width : meta.height) ?? 0;
  const min = MIN_SIZE[kind];
  if (width < min.width || height < min.height) {
    throw new BrandingError((cevir) => cevir(SITE_ISLEM)('gorselKucuk', { en: width, boy: height, enAz: min.width, boyAz: min.height }));
  }

  const base = () => sharp(input, { limitInputPixels: 60_000_000, failOn: 'error' }).autoOrient().timeout({ seconds: PIPELINE_TIMEOUT_SECONDS });
  let pipeline: Sharp;
  let contentType: BrandingOutput['contentType'] = 'image/png';
  switch (kind) {
    case 'logo':
      pipeline = base().resize({ width: 1200, height: 480, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9, adaptiveFiltering: true });
      break;
    case 'logo_mobile':
      pipeline = base().resize({ width: 600, height: 240, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9, adaptiveFiltering: true });
      break;
    case 'favicon':
      pipeline = base()
        .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png({ compressionLevel: 9 });
      break;
    case 'hero':
      contentType = 'image/jpeg';
      pipeline = base().resize({ width: 2400, height: 1600, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).toColorspace('srgb').jpeg({ quality: 82, mozjpeg: true });
      break;
    case 'og':
      contentType = 'image/jpeg';
      pipeline = base().resize(1200, 630, { fit: 'cover', position: sharp.strategy.attention }).flatten({ background: '#ffffff' }).toColorspace('srgb').jpeg({ quality: 85, mozjpeg: true });
      break;
  }

  let { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  if (data.length > OUTPUT_LIMIT) {
    // Fotoğraf benzeri logolar için paletli PNG, fotoğraflar için daha düşük JPEG kalitesi
    const retry =
      kind === 'favicon'
        ? base().resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ palette: true })
        : kind === 'logo' || kind === 'logo_mobile'
          ? base().resize({ width: kind === 'logo' ? 1200 : 600, height: kind === 'logo' ? 480 : 240, fit: 'inside', withoutEnlargement: true }).png({ palette: true, quality: 90 })
          : kind === 'og'
            ? base().resize(1200, 630, { fit: 'cover', position: sharp.strategy.attention }).flatten({ background: '#ffffff' }).jpeg({ quality: 70, mozjpeg: true })
            : base().resize({ width: 2000, height: 1400, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 70, mozjpeg: true });
    ({ data, info } = await retry.toBuffer({ resolveWithObject: true }));
    if (data.length > OUTPUT_LIMIT) throw new BrandingError((cevir) => cevir(SITE_ISLEM)('gorselBuyuk'));
  }
  return { buffer: data, contentType, ext: contentType === 'image/png' ? 'png' : 'jpg', width: info.width, height: info.height };
}

/** Yalnızca bu organizasyonun marka klasöründeki yollar silinebilir */
export function isOwnBrandingPath(orgId: string, value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith(`organizations/${orgId}/branding/`) && !value.includes('..');
}
