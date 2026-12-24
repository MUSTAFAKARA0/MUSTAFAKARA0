import 'server-only';
import { createHash } from 'node:crypto';
import { cache } from 'react';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import type { Locale, Modul, Sozluk, T } from '@/i18n/cekirdek';
import { dilMi, girisYapti, giristeSecildi, kisiSecti, panelCerezDili, panelCereziCoz, panelCereziYaz, panelDiliAcik, type PanelCerezi } from '@/i18n/panel-cerez';
import { konsolYoluCevrildi } from '@/i18n/konsol-yollari';
import { ceviriciSunucu, setLocale } from '@/i18n/sunucu';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { createSessionClient } from '@/lib/supabase/server';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

/**
 * Ofis panelinin dili (kullanıcıya özel, varsayılan Türkçe).
 * Anahtar: PANEL_DIL (i18n/panel-cerez.ts › panelDiliAcik); kapalıyken çerez hiç okunmaz.
 *
 * Çerez yalnız /admin ve /api/admin altında gönderilir: ofis sitesi bu değeri görmez. Platform konsolunun seçimi ayrı
 * çerezdedir ve yalnız /platform ve /api/platform altında gönderilir; hesaptaki kayıt (profiles.panel_locale) ortaktır.
 */
export { panelDiliAcik };

const CEREZLER = [
  { ad: 'eg_panel_dil', yol: '/admin' },
  { ad: 'eg_panel_dil_api', yol: '/api/admin' },
] as const;
/** Yalnız /admin altında gönderilir: varlığı isteğin panele geldiğini gösterir (kok-404-dili.ts) */
export const PANEL_DIL_CEREZI = CEREZLER[0].ad;
const KONSOL_CEREZI = [
  { ad: 'eg_konsol_dil', yol: '/platform' },
  { ad: 'eg_konsol_dil_api', yol: '/api/platform' },
] as const;
/** Yalnız /platform altında gönderilir (kok-404-dili.ts) */
export const KONSOL_DIL_CEREZI = KONSOL_CEREZI[0].ad;
type Cerezler = typeof CEREZLER | typeof KONSOL_CEREZI;
const BIR_YIL = 60 * 60 * 24 * 365;

async function cerezOku(cerezler: Cerezler = CEREZLER): Promise<PanelCerezi> {
  const depo = await cookies();
  return panelCereziCoz(cerezler.map((c) => depo.get(c.ad)?.value).find(Boolean));
}
async function cerezYaz(c: PanelCerezi, cerezler: Cerezler = CEREZLER): Promise<void> {
  const depo = await cookies();
  for (const { ad, yol } of cerezler)
    depo.set(ad, panelCereziYaz(c), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: yol, maxAge: BIR_YIL });
}

const ozet = (kullanici: string) => createHash('sha256').update(`eg-panel-dil|${kullanici}`).digest('hex').slice(0, 12);

/** Oturumdaki kişi, belirteçten yerel okunur (ek istek yok). Yalnız dil seçimi içindir; yetki kararında KULLANILMAZ. */
async function oturumKisisi(): Promise<string | null> {
  try {
    const { data } = await (await createSessionClient()).auth.getSession();
    const govde = JSON.parse(Buffer.from((data.session?.access_token ?? '').split('.')[1] ?? '', 'base64url').toString('utf8')) as { sub?: unknown };
    return typeof govde.sub === 'string' ? govde.sub : null;
  } catch {
    return null;
  }
}

async function secim(cerezler: Cerezler): Promise<Locale> {
  const [c, kisi] = await Promise.all([cerezOku(cerezler), oturumKisisi()]);
  return panelCerezDili(c, kisi && ozet(kisi));
}

/** Konsoldan gelen sunucu eylemi ya da /api/platform isteği: işlemin yapıldığı ekran çevrildiyse konsol dili, değilse Türkçe; konsol isteği değilse null */
async function konsolEylemDili(): Promise<Locale | null> {
  const depo = await cookies();
  if (!KONSOL_CEREZI.some((c) => depo.has(c.ad))) return null;
  const ekran = (await headers()).get('referer') ?? '';
  return URL.canParse(ekran) && konsolYoluCevrildi(new URL(ekran).pathname) ? secim(KONSOL_CEREZI) : 'tr';
}

/**
 * Bu isteğin panel dili; sunucu bileşenleri için de kaydeder (`useT` / `getT` bu dili kullanır). Kök düzen ve
 * requirePageContext çağırır; oturumsuz sayfa, generateMetadata, sunucu eylemi ve /api/admin rotası kendisi çağırır.
 */
export const panelDili = cache(async (): Promise<Locale> => {
  if (!panelDiliAcik()) return 'tr';
  const dil = (await konsolEylemDili()) ?? (await secim(CEREZLER));
  setLocale(dil);
  return dil;
});

/** Panel dilinde çevirici: `const t = await panelT(M)` (async sayfa, metadata, sunucu eylemi, /api/admin) */
export const panelT = async <D extends Sozluk>(m: Modul<D>): Promise<T<D>> => ceviriciSunucu(m, await panelDili());
/** Aynı istekte birkaç modül gerekiyorsa: `const cevir = await panelCevirici(); cevir(M)` */
export async function panelCevirici() {
  const dil = await panelDili();
  return <D extends Sozluk>(m: Modul<D>): T<D> => ceviriciSunucu(m, dil);
}

/** Sayfa başlığı: `export const generateMetadata = panelBasligi(BUGUN, 'baslik')` */
export const panelBasligi =
  <D extends Sozluk>(m: Modul<D>, anahtar: { [K in keyof D]: D[K] extends string ? K : never }[keyof D] & string, ek: Metadata = {}) =>
  async (): Promise<Metadata> => ({ title: ((await panelT(m)) as unknown as (k: string) => string)(anahtar), ...ek });

/** Konsolda seçili dil. Ekranı etkilemez: kök düzen bütün konsol ekranlarında çalışır, dili yalnız çevrilmiş ekran uygular. */
export const konsolSecimi = cache(async (): Promise<Locale> => (panelDiliAcik() ? secim(KONSOL_CEREZI) : 'tr'));

/** Çevrilmiş konsol ekranı (i18n/konsol-yollari.ts) metin okumadan ÖNCE çağırır; öteki ekranlar çağırmaz ve Türkçe kalır */
export async function konsolDili(): Promise<Locale> {
  const dil = await konsolSecimi();
  setLocale(dil);
  return dil;
}

/** Çevrilmiş konsol ekranının başlığı. Kök düzenin şablonu Türkçedir; başka dilde başlığın tamamı burada kurulur. */
export const konsolBasligi =
  <D extends Sozluk>(m: Modul<D>, anahtar: { [K in keyof D]: D[K] extends string ? K : never }[keyof D] & string) =>
  async (): Promise<Metadata> => {
    const dil = await konsolDili();
    const baslik = (ceviriciSunucu(m, dil) as unknown as (k: string) => string)(anahtar);
    return { title: dil === 'tr' ? baslik : { absolute: `${baslik} | ${PLATFORM_BRAND.name} · ${ceviriciSunucu(KONSOL_KABUK, dil)('konsolAdi')}` } };
  };

/** Geçiş (panel_locale) uygulanmamışsa sütun yoktur: seçim yalnız çerezde kalır */
const sutunYok = (kod: string | undefined) => kod === '42703' || kod === 'PGRST204';

async function hesaptaOku(kullanici: string): Promise<Locale | null> {
  const { data, error } = await (await createSessionClient()).from('profiles').select('panel_locale').eq('id', kullanici).maybeSingle();
  if (error && !sutunYok(error.code)) console.warn('[panel-dili] okunamadı', { code: error.code });
  return dilMi(data?.panel_locale) ? data.panel_locale : null;
}
async function hesabaYaz(kullanici: string, dil: Locale): Promise<void> {
  const { error } = await (await createSessionClient()).from('profiles').update({ panel_locale: dil }).eq('id', kullanici);
  if (error && !sutunYok(error.code)) console.warn('[panel-dili] yazılamadı', { code: error.code });
}

/** Seçici: oturum varsa kişinin, yoksa giriş sayfasının dili */
export async function panelDiliSec(dil: Locale, cerezler: Cerezler = CEREZLER): Promise<void> {
  const [c, kisi] = await Promise.all([cerezOku(cerezler), oturumKisisi()]);
  await cerezYaz(kisi ? kisiSecti(c, ozet(kisi), dil) : giristeSecildi(c, dil), cerezler);
  if (kisi) await hesabaYaz(kisi, dil);
}

/** Giriş başarılı olunca (giriş, davet, şifre bağlantısı): giriş sayfasında seçilen ya da hesapta kayıtlı dil bu cihaza yazılır */
export async function panelDiliGiris(kullanici: string, cerezler: Cerezler = CEREZLER): Promise<void> {
  if (!panelDiliAcik()) return;
  const c = await cerezOku(cerezler);
  const kisi = ozet(kullanici);
  const yeni = girisYapti(c, kisi, c.yeni && c.giris ? null : await hesaptaOku(kullanici));
  await cerezYaz(yeni, cerezler);
  if (c.yeni && c.giris) await hesabaYaz(kullanici, c.giris);
}

export const konsolDiliSec = (dil: Locale): Promise<void> => panelDiliSec(dil, KONSOL_CEREZI);
export const konsolDiliGiris = (kullanici: string): Promise<void> => panelDiliGiris(kullanici, KONSOL_CEREZI);
