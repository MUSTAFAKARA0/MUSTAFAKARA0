import { trCevirici, type T } from '@/i18n/cekirdek';
import { MARKA_GORSELI } from '@/i18n/tr/panel/marka-gorseli';

/**
 * Marka SVG'si (logo, mobil logo, site simgesi) yükleyenin TARAYICISINDA PNG'ye dönüştürülür; sunucu yalnız piksel görsel alır.
 * Dönüştürme <img> + <canvas> ile yapılır: bu yolda SVG betik çalıştırmaz ve dış kaynak yüklemez.
 */
export type SvgLogoKind = 'logo' | 'logo_mobile' | 'favicon';

export const SVG_LOGO_BOX: Record<SvgLogoKind, { width: number; height: number }> = {
  logo: { width: 1200, height: 480 },
  logo_mobile: { width: 600, height: 240 },
  favicon: { width: 512, height: 512 },
};

/** En küçük tuval: logolarda sunucunun kabul ettiği en küçük ölçü (src/modules/media/branding.ts › MIN_SIZE), site simgesinde tam kare */
const SVG_LOGO_MIN: Record<SvgLogoKind, { width: number; height: number }> = {
  logo: { width: 120, height: 40 },
  logo_mobile: { width: 80, height: 30 },
  favicon: { width: 512, height: 512 },
};

type GorselT = T<typeof MARKA_GORSELI.tr>;
const TR = trCevirici(MARKA_GORSELI);
const MAX_BYTES = 1024 * 1024;
const LOAD_TIMEOUT_MS = 20_000;

export class SvgLogoError extends Error {}

const FORBIDDEN = [/<script/i, /<foreignObject/i, /<!ENTITY/i, /<!DOCTYPE/i, /\son[a-z]+\s*=/i, /javascript:/i, /(xlink:)?href\s*=\s*["'](?!#)/i, /<image/i, /<use[^>]+href\s*=\s*["'][^#]/i, /@import/i, /url\(\s*["']?(?!#)/i];

export const isSvgFile = (file: { type: string; name: string }): boolean => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

/** Yalnız düz vektör çizim: betik, dış kaynak, gömülü içerik yok. Sorun varsa kullanıcı iletisi döner */
export function svgLogoProblem(text: string, bytes: number, t: GorselT = TR): string | null {
  if (bytes > MAX_BYTES) return t('svgBuyuk');
  if (FORBIDDEN.some((re) => re.test(text))) return t('svgGuvenlik');
  return null;
}

const absolute = (value: string | null): number => (value && /^\s*\d*\.?\d+(px)?\s*$/.test(value) ? Number.parseFloat(value) : 0);

/** Çizimin en / boy ölçüsü: önce viewBox, yoksa width ve height; ikisi de yoksa SVG varsayılanı (300 × 150) */
export function svgLogoSize(attr: (name: 'viewBox' | 'width' | 'height') => string | null): { width: number; height: number } {
  const box = (attr('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) return { width: box[2], height: box[3] };
  const width = absolute(attr('width'));
  const height = absolute(attr('height'));
  return width > 0 && height > 0 ? { width, height } : { width: 300, height: 150 };
}

/** Kutunun içine oranı koruyarak sığan en büyük boyut */
export function fitInside(size: { width: number; height: number }, box: { width: number; height: number }) {
  const scale = Math.min(box.width / size.width, box.height / size.height);
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** Tuval ölçüsü: çok dik ya da çok yatay çizimde eksik kalan kenar saydam boşlukla en küçük ölçüye tamamlanır; site simgesi kare olur */
export function svgLogoCanvas(out: { width: number; height: number }, kind: SvgLogoKind) {
  return { width: Math.max(out.width, SVG_LOGO_MIN[kind].width), height: Math.max(out.height, SVG_LOGO_MIN[kind].height) };
}

/** SVG ise PNG dosyasına çevirir; değilse dosyayı olduğu gibi döndürür. Yalnız tarayıcıda çağrılır */
export async function toUploadableLogo(file: File, kind: string, t: GorselT = TR): Promise<File> {
  if (!isSvgFile(file)) return file;
  if (!(kind in SVG_LOGO_BOX)) throw new SvgLogoError(t('svgYalnizLogo'));
  const box = SVG_LOGO_BOX[kind as SvgLogoKind];
  const text = await file.text();
  const problem = svgLogoProblem(text, file.size, t);
  if (problem) throw new SvgLogoError(problem);

  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw new SvgLogoError(t('svgDonusmedi'));
  const size = svgLogoSize((name) => root.getAttribute(name));
  const out = fitInside(size, box);
  // Boyutsuz SVG bazı tarayıcılarda 0 × 0 çizilir; ölçü açıkça yazılır
  if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
  root.setAttribute('width', String(out.width));
  root.setAttribute('height', String(out.height));

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new SvgLogoError(t('svgDonusmedi'))), LOAD_TIMEOUT_MS);
      el.onload = () => (clearTimeout(timer), resolve(el));
      el.onerror = () => (clearTimeout(timer), reject(new SvgLogoError(t('svgDonusmedi'))));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    Object.assign(canvas, svgLogoCanvas(out, kind as SvgLogoKind));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new SvgLogoError(t('svgDonusmedi'));
    ctx.drawImage(img, Math.round((canvas.width - out.width) / 2), Math.round((canvas.height - out.height) / 2), out.width, out.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new SvgLogoError(t('svgDonusmedi'));
    return new File([png], file.name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' });
  } catch (e) {
    throw e instanceof SvgLogoError ? e : new SvgLogoError(t('svgDonusmedi'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
