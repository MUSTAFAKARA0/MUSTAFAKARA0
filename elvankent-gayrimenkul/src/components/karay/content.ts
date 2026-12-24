import { CARD_PLAN_KEYS, joinNames, planNames, planPhrase } from '@/components/karay/plans';
import { etiketHaritasi, type T } from '@/i18n/cekirdek';
import type { KARAY_PAKET } from '@/i18n/tr/karay/paket';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { ROLES as ROLE_IDS } from '@/platform/auth/permissions';
import { PLAN_IDS, type FeatureKey } from '@/platform/features/catalog';
import { THEME_LIST } from '@/theme-engine/themes';

/*
 * KARAYS tanıtım sayfasının içeriği (APEX + SIGNATURE, 2027). Yalnızca ana dalda ve canlıda GERÇEKTEN var olan yetenekler
 * anlatılır (scratchpad satış envanteri "Canlı" satırları): CRM ve satış aşamaları, görevler / takvim / Bugün, KARAYS Match,
 * Akıllı Sunum, analitik, Talep Radar (17.12.2026'da canlı), ekip ve roller, ofis siteleri ve temalar, paketler. Henüz canlı
 * olmayanlar (çevrimiçi ödeme, sabah özeti e-postası gönderimi) YAZILMAZ. Müşteri sayısı, istatistik, referans veya yorum yoktur (KARAY-31); sayfadaki
 * her sayı bu dizilerin uzunluğundan türetilir. Paket bilgisi elle yazılmaz: plans.ts üzerinden src/platform/features/catalog.ts.
 * Metinler sözlüktedir (i18n/tr/karay/tanitim.ts); burada sıra ve paket hakkı durur, simgeler modul-simgeleri.ts'tedir.
 */

export type ModuleKey = 'crm' | 'gorev' | 'match' | 'sunum' | 'analitik' | 'radar' | 'ekip' | 'talep' | 'ilan' | 'site' | 'alan';

export interface ProductModule {
  key: ModuleKey;
  title: string;
  text: string;
  /** Rozet: bu anahtarların hepsini içeren paketler (yoksa her pakette) */
  plan?: readonly FeatureKey[];
  /** Kartın bir kısmı üst pakette: rozete eklenir ("… · <ne>: <paketler>"); kaynak katalog (planPhrase) */
  more?: { what: string; keys: readonly FeatureKey[] };
  /** Izgarada geniş kart */
  wide?: boolean;
}

const CRM_EK: readonly FeatureKey[] = ['crm.kanban', 'crm.stages_custom', 'crm.timeline'];

/** Sayfanın bütün içerik dizileri, verilen çeviricilerin dilinde (page.tsx) */
export function tanitimIcerigi(t: T<typeof KARAY_TANITIM.tr>, tPaket: T<typeof KARAY_PAKET.tr>, tRol: T<typeof ROLLER.tr>) {
  const paketler = (keys: readonly FeatureKey[]) => planPhrase(keys, undefined, tPaket);
  const paketAdlari = planNames(tPaket);
  /** Ekip rolleri: tek kaynak src/platform/auth/permissions.ts (ROLES, ROLE_LABELS); elle kopyalanmaz (D-5) */
  const rolAdlari = etiketHaritasi(ROLLER, 'rol', tRol);
  const ROLES: readonly string[] = ROLE_IDS.map((r) => rolAdlari[r]);
  const rolListesi = ROLES.map((r) => r.toLocaleLowerCase(t.locale)).join(', ');

  const MODULES: readonly ProductModule[] = [
    {
      key: 'match',
      title: t('modul.match.baslik'),
      text: t('modul.match.metin'),
      plan: CARD_PLAN_KEYS.match,
      wide: true,
    },
    {
      key: 'sunum',
      title: t('modul.sunum.baslik'),
      text: t('modul.sunum.metin'),
      plan: CARD_PLAN_KEYS.sunum,
    },
    {
      key: 'crm',
      title: t('modul.crm.baslik'),
      text: t('modul.crm.metin', { paket: paketler(CRM_EK) }),
      plan: CARD_PLAN_KEYS.crm,
      more: { what: t('modul.crm.ek'), keys: CRM_EK },
    },
    {
      key: 'gorev',
      title: t('modul.gorev.baslik'),
      text: t('modul.gorev.metin'),
      plan: CARD_PLAN_KEYS.gorev,
      wide: true,
    },
    {
      key: 'analitik',
      title: t('modul.analitik.baslik'),
      text: t('modul.analitik.metin', { paket: paketler(['analytics.conversion']) }),
      plan: ['analytics.engagement'],
      more: { what: t('modul.analitik.ek'), keys: ['analytics.conversion'] },
      wide: true,
    },
    {
      key: 'radar',
      title: t('modul.radar.baslik'),
      text: t('modul.radar.metin'),
      plan: ['analytics.demand'],
      wide: true,
    },
    {
      key: 'ekip',
      title: t('modul.ekip.baslik'),
      text: t('modul.ekip.metin', { roller: rolListesi, paket: paketler(CARD_PLAN_KEYS.ekip) }),
      more: { what: t('modul.ekip.ek'), keys: CARD_PLAN_KEYS.ekip },
    },
    {
      key: 'talep',
      title: t('modul.talep.baslik'),
      text: t('modul.talep.metin'),
    },
    {
      key: 'ilan',
      title: t('modul.ilan.baslik'),
      text: t('modul.ilan.metin', { paket: paketler(['pdf.brochure']) }),
      more: { what: t('modul.ilan.ek'), keys: ['pdf.brochure'] },
    },
    {
      key: 'site',
      title: t('modul.site.baslik'),
      text: t('modul.site.metin', { sayi: THEME_LIST.length }),
    },
    {
      key: 'alan',
      title: t('modul.alan.baslik'),
      text: t('modul.alan.metin'),
    },
  ];

  /** Bir talebin panel içindeki yolu (gerçek sıra: talep → kriter → eşleşme → sunum → görev → satış aşaması) */
  const JOURNEY: readonly { title: string; text: string; tag: string; plan?: readonly FeatureKey[] }[] = [
    { tag: t('yol.talep.etiket'), title: t('yol.talep.baslik'), text: t('yol.talep.metin') },
    { tag: t('yol.kriter.etiket'), title: t('yol.kriter.baslik'), text: t('yol.kriter.metin') },
    { tag: t('yol.eslesme.etiket'), title: t('yol.eslesme.baslik'), text: t('yol.eslesme.metin'), plan: CARD_PLAN_KEYS.match },
    { tag: t('yol.sunum.etiket'), title: t('yol.sunum.baslik'), text: t('yol.sunum.metin'), plan: CARD_PLAN_KEYS.sunum },
    { tag: t('yol.gorev.etiket'), title: t('yol.gorev.baslik'), text: t('yol.gorev.metin'), plan: CARD_PLAN_KEYS.gorev },
    { tag: t('yol.satis.etiket'), title: t('yol.satis.baslik'), text: t('yol.satis.metin') },
  ];

  const STEPS = [
    { title: t('adim.tanisma.baslik'), text: t('adim.tanisma.metin') },
    { title: t('adim.kurulum.baslik'), text: t('adim.kurulum.metin') },
    { title: t('adim.onizleme.baslik'), text: t('adim.onizleme.metin') },
    { title: t('adim.yayin.baslik'), text: t('adim.yayin.metin') },
  ];

  /** Site yayın akışı: chip, ürün arayüzündeki durum kavramlarıdır (Taslak, Önizleme, Canlı, Önceki sürüm); durum: karay.css'in tanıdığı değer */
  const WALK_STEPS = (['taslak', 'onizleme', 'canli', 'onceki'] as const).map((k) => ({
    durum: KARAY_TANITIM.tr[`akis.${k}.etiket`],
    title: t(`akis.${k}.baslik`),
    // i18n-disi: sözlük anahtarı
    text: t(`akis.${k}.metin`),
    chip: t(`akis.${k}.etiket`),
  }));

  const SECURITY = [
    [t('guvenlik.ayri.baslik'), t('guvenlik.ayri.metin')],
    [t('guvenlik.yetki.baslik'), t('guvenlik.yetki.metin')],
    [t('guvenlik.mfa.baslik'), t('guvenlik.mfa.metin')],
    [t('guvenlik.kayit.baslik'), t('guvenlik.kayit.metin')],
  ] as const;

  const FAQ = [
    { q: t('sss.ofisMi.soru'), a: t('sss.ofisMi.cevap') },
    { q: t('sss.marka.soru'), a: t('sss.marka.cevap') },
    { q: t('sss.alanAdi.soru'), a: t('sss.alanAdi.cevap') },
    { q: t('sss.veri.soru'), a: t('sss.veri.cevap') },
    { q: t('sss.gorunum.soru'), a: t('sss.gorunum.cevap') },
    { q: t('sss.paket.soru'), a: t('sss.paket.cevap', { paketler: joinNames(PLAN_IDS.map((p) => paketAdlari[p]), tPaket), sayi: PLAN_IDS.length }) },
    { q: t('sss.portal.soru'), a: t('sss.portal.cevap') },
    { q: t('sss.disaAktar.soru'), a: t('sss.disaAktar.cevap') },
  ];

  return { MODULES, JOURNEY, STEPS, WALK_STEPS, ROLES, rolListesi, SECURITY, FAQ };
}
