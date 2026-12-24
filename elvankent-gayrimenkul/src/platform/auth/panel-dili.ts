import 'server-only';
import { createHash } from 'node:crypto';
import { cache } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { Locale, Modul, Sozluk, T } from '@/i18n/cekirdek';
import { dilMi, girisYapti, giristeSecildi, kisiSecti, panelCerezDili, panelCereziCoz, panelCereziYaz, type PanelCerezi } from '@/i18n/panel-cerez';
import { ceviriciSunucu, setLocale } from '@/i18n/sunucu';
import { createSessionClient } from '@/lib/supabase/server';

/**
 * Ofis panelinin dili (kullanıcıya özel, varsayılan Türkçe).
 *
 * ANAHTAR: `PANEL_DIL=1` (yalnız sunucu). Tanımlı değilse seçici çizilmez, seçim ucu 404'tür, çerez hiç okunmaz ve panel
 * bugünkü gibi Türkçedir. Panelin bütün ekranları çevrilene kadar canlıda TANIMLANMAZ.
 *
 * Çerez yalnız /admin ve /api/admin altında gönderilir: ofis sitesi ve konsol bu değeri görmez.
 */
export const panelDiliAcik = (): boolean => process.env.PANEL_DIL === '1';

const CEREZLER = [
  { ad: 'eg_panel_dil', yol: '/admin' },
  { ad: 'eg_panel_dil_api', yol: '/api/admin' },
] as const;
const BIR_YIL = 60 * 60 * 24 * 365;

async function cerezOku(): Promise<PanelCerezi> {
  const depo = await cookies();
  return panelCereziCoz(CEREZLER.map((c) => depo.get(c.ad)?.value).find(Boolean));
}
async function cerezYaz(c: PanelCerezi): Promise<void> {
  const depo = await cookies();
  for (const { ad, yol } of CEREZLER)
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

/**
 * Bu isteğin panel dili; sunucu bileşenleri için de kaydeder (`useT` / `getT` bu dili kullanır). Kök düzen ve
 * requirePageContext çağırır; oturumsuz sayfa, generateMetadata, sunucu eylemi ve /api/admin rotası kendisi çağırır.
 */
export const panelDili = cache(async (): Promise<Locale> => {
  if (!panelDiliAcik()) return 'tr';
  const [c, kisi] = await Promise.all([cerezOku(), oturumKisisi()]);
  const dil = panelCerezDili(c, kisi && ozet(kisi));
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
export async function panelDiliSec(dil: Locale): Promise<void> {
  const [c, kisi] = await Promise.all([cerezOku(), oturumKisisi()]);
  await cerezYaz(kisi ? kisiSecti(c, ozet(kisi), dil) : giristeSecildi(c, dil));
  if (kisi) await hesabaYaz(kisi, dil);
}

/** Giriş başarılı olunca (giriş, davet, şifre bağlantısı): giriş sayfasında seçilen ya da hesapta kayıtlı dil bu cihaza yazılır */
export async function panelDiliGiris(kullanici: string): Promise<void> {
  if (!panelDiliAcik()) return;
  const c = await cerezOku();
  const kisi = ozet(kullanici);
  const yeni = girisYapti(c, kisi, c.yeni && c.giris ? null : await hesaptaOku(kullanici));
  await cerezYaz(yeni);
  if (c.yeni && c.giris) await hesabaYaz(kullanici, c.giris);
}
