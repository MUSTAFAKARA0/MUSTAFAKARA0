import 'server-only';
import type { Locale } from '@/i18n/cekirdek';
import { dilMi, panelDiliAcik } from '@/i18n/panel-cerez';
import type { DB } from '@/lib/supabase/server';

/**
 * E-postanın dili ALICININ hesabında kayıtlı panel dilidir (profiles.panel_locale; işlemi yapanın dili değildir). Kayıt yoksa,
 * PANEL_DIL kapalıysa (veritabanına hiç sorulmaz), sütun henüz yoksa ya da okunamazsa Türkçedir: dil, gönderimi engellemez.
 */
const SUTUN_YOK = ['42703', 'PGRST204'];
/** Bir ofiste dili sorulacak en çok kişi; aşılırsa kalanlara Türkçe gider */
const EN_COK_KISI = 50;

const uyar = (code: string | undefined) => {
  if (!SUTUN_YOK.includes(code ?? '')) console.warn('[alici-dili] okunamadı', { code: code ?? 'yok' });
};

export async function kisiDili(db: DB | null, kullanici: string | null | undefined): Promise<Locale> {
  if (!panelDiliAcik() || !db || !kullanici) return 'tr';
  try {
    const { data, error } = await db.from('profiles').select('panel_locale').eq('id', kullanici).maybeSingle();
    if (error) uyar(error.code);
    return dilMi(data?.panel_locale) ? data.panel_locale : 'tr';
  } catch {
    return 'tr';
  }
}

/** Bildirim adresi düz e-postadır: hesabı olan `adaylar` içinden İngilizce seçmiş kişilerin adresleri */
async function ingilizceAdresler(db: DB, adaylar: () => Promise<string[]>): Promise<Set<string>> {
  try {
    const { data, error } = await db.from('profiles').select('id').in('id', await adaylar()).eq('panel_locale', 'en').limit(EN_COK_KISI);
    if (error) uyar(error.code);
    const kisiler = await Promise.all((data ?? []).map((p) => db.auth.admin.getUserById(p.id)));
    return new Set(kisiler.map((k) => k.data.user?.email?.toLowerCase()).filter((e): e is string => !!e));
  } catch {
    return new Set();
  }
}

export interface AliciGrubu {
  dil: Locale;
  adresler: string[];
}
/** Alıcılar dillerine göre ayrılır; hepsi aynı dildeyse tek gruptur (tek e-posta, bugünkü gibi) */
async function grupla(db: DB, adresler: string[], adaylar: () => Promise<string[]>): Promise<AliciGrubu[]> {
  if (!panelDiliAcik() || adresler.length === 0) return [{ dil: 'tr', adresler }];
  const en = await ingilizceAdresler(db, adaylar);
  const gruplar: AliciGrubu[] = [
    { dil: 'tr', adresler: adresler.filter((a) => !en.has(a.toLowerCase())) },
    { dil: 'en', adresler: adresler.filter((a) => en.has(a.toLowerCase())) },
  ];
  return gruplar.filter((g) => g.adresler.length > 0);
}

/** Ofisin bildirim adresleri: dil yalnız o ofisin etkin üyelerinden bilinir */
export const ofisAlicilari = (db: DB, ofis: string, adresler: string[]): Promise<AliciGrubu[]> =>
  grupla(db, adresler, async () => ((await db.from('organization_members').select('user_id').eq('organization_id', ofis).eq('status', 'active').limit(200)).data ?? []).map((u) => u.user_id));

/** KARAYS'ın kendi bildirim adresleri: platform yöneticileri */
export const platformAlicilari = (db: DB, adresler: string[]): Promise<AliciGrubu[]> =>
  grupla(db, adresler, async () => ((await db.from('profiles').select('id').eq('is_super_admin', true).limit(EN_COK_KISI)).data ?? []).map((p) => p.id));

/** Tekillik anahtarı: Türkçe gönderimin anahtarı değişmez */
export const dilAnahtari = (anahtar: string, dil: Locale): string => (dil === 'tr' ? anahtar : `${anahtar}/${dil}`);
