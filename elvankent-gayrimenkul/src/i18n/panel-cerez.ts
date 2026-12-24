/**
 * Panel dili çerezi (saf). Ofis sitesinin dilinden bağımsızdır: site dili adresten, panel dili kullanıcının seçiminden gelir.
 *
 * Değer nokta ile ayrılmış kayıtlardır: `g-en` giriş sayfasının dili, `yeni` girişte seçilip henüz bir kişiye bağlanmamış
 * seçim, `<kişi özeti>-en` o kişinin seçimi. Ortak bilgisayarda bir danışmanın seçimi ötekine geçmez.
 */
import { LOCALES, type Locale } from '@/i18n/cekirdek';

/**
 * TEK ANAHTAR: `PANEL_DIL=1` (yalnız sunucu ortam değişkeni). Tanımlı değilse seçici çizilmez, seçim ucu 404'tür, çerez okunmaz ve
 * panel Türkçedir. Panelin bütün ekranları çevrilene kadar canlıda TANIMLANMAZ.
 */
export const panelDiliAcik = (): boolean => process.env.PANEL_DIL === '1';

export interface PanelCerezi {
  giris: Locale | null;
  yeni: boolean;
  /** En son seçim yapan başta */
  kisiler: [ozet: string, dil: Locale][];
}
const EN_COK_KISI = 8;
export const dilMi = (v: unknown): v is Locale => (LOCALES as readonly unknown[]).includes(v);

/** Bozuk ya da bilinmeyen kayıt yok sayılır */
export function panelCereziCoz(deger: string | null | undefined): PanelCerezi {
  const c: PanelCerezi = { giris: null, yeni: false, kisiler: [] };
  for (const kayit of (deger ?? '').slice(0, 400).split('.')) {
    const m = /^(g|[0-9a-f]{12})-([a-z]{2})$/.exec(kayit);
    if (kayit === 'yeni') c.yeni = true;
    else if (m && dilMi(m[2])) {
      if (m[1] === 'g') c.giris = m[2];
      else c.kisiler.push([m[1], m[2]]);
    }
  }
  return c;
}
export const panelCereziYaz = (c: PanelCerezi): string =>
  [c.giris && `g-${c.giris}`, c.giris && c.yeni && 'yeni', ...c.kisiler.slice(0, EN_COK_KISI).map(([k, d]) => `${k}-${d}`)].filter(Boolean).join('.');

/** Oturum varsa kişinin kendi seçimi, yoksa giriş sayfasının dili; kayıt yoksa Türkçe */
export const panelCerezDili = (c: PanelCerezi, kisi: string | null): Locale => (kisi ? c.kisiler.find(([k]) => k === kisi)?.[1] : c.giris) ?? 'tr';

export const kisiSecti = (c: PanelCerezi, kisi: string, dil: Locale): PanelCerezi => ({ ...c, kisiler: [[kisi, dil], ...c.kisiler.filter(([k]) => k !== kisi)] });
export const giristeSecildi = (c: PanelCerezi, dil: Locale): PanelCerezi => ({ ...c, giris: dil, yeni: true });
/** Giriş yapıldı: giriş sayfasında yeni seçilmiş dil ya da (yoksa) kayıtlı dil kişiye bağlanır */
export function girisYapti(c: PanelCerezi, kisi: string, kayitli: Locale | null): PanelCerezi {
  const dil = (c.yeni ? c.giris : null) ?? kayitli;
  return { ...(dil ? kisiSecti(c, kisi, dil) : c), yeni: false };
}
