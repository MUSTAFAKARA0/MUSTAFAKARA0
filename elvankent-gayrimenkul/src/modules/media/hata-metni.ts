import type { T } from '@/i18n/cekirdek';
import { FOTOGRAF_HATASI } from '@/i18n/tr/panel/fotograf-hatasi';

/** Türkçe kalıp → aynı metni tanıyan ifade; {ad} yer tutucuları yakalanır */
const KALIPLAR = Object.entries(FOTOGRAF_HATASI.tr).map(([anahtar, metin]) => ({
  anahtar: anahtar as keyof typeof FOTOGRAF_HATASI.tr,
  ifade: new RegExp(`^${metin.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+?)')}$`),
}));

/**
 * Fotoğraf kaydındaki hata nedeni (media_assets.error; veritabanında Türkçesi saklanır), `t`nin dilinde.
 * Türkçede ve tanınmayan metinde kayıtlı metin aynen döner.
 */
export function fotografHatasi(kayitli: string, t: T<typeof FOTOGRAF_HATASI.tr>): string {
  if (t.locale === 'tr') return kayitli;
  for (const { anahtar, ifade } of KALIPLAR) {
    const m = ifade.exec(kayitli);
    if (m) return (t as unknown as (k: string, p?: Record<string, string>) => string)(anahtar, m.groups);
  }
  return kayitli;
}
