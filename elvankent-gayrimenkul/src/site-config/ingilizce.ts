import { MENU } from '@/i18n/tr/site/menu';
import type { T } from '@/i18n/cekirdek';
import type { OrgSettings } from '@/platform/tenant/default-settings';
import type { DilIsareti, HomeSectionConfig, SiteConfig } from '@/site-config/schema';

/**
 * İngilizce sayfada ofisin site ayarlarından okunan metinler (saf). Türkçe sayfada HİÇ çağrılmaz.
 *
 * Sıra: ofisin yazdığı İngilizce karşılık (`en`) → sitenin kendi İngilizce metni (ofis metni varsayılanla aynıysa ya da
 * bölümün varsayılanı varsa) → ofisin Türkçe metni, `dil: 'tr'` işaretiyle (bileşen `lang="tr"` yazar).
 */
type MenuT = T<typeof MENU.tr>;

/** Türkçe varsayılan etiketler: menüyü düzenleyip adı değiştirmeyen ofiste "Satılık" yine "For sale" olur */
const VARSAYILAN = new Map(Object.entries(MENU.tr).map(([k, v]) => [v, k as keyof typeof MENU.tr]));

function etiket(metin: string, en: string | undefined, t: MenuT): { metin: string } & DilIsareti {
  if (en) return { metin: en };
  const anahtar = VARSAYILAN.get(metin as never);
  return anahtar ? { metin: t(anahtar) } : { metin, dil: 'tr' };
}

function baglanti<L extends { label: string; en?: string }>(l: L, t: MenuT): L & DilIsareti {
  const { metin, dil } = etiket(l.label, l.en, t);
  return { ...l, label: metin, ...(dil ? { dil } : {}) };
}

/** Varsayılan metni olan bölümde çevrilmemiş ofis metni yerine İngilizce varsayılan görünür; serbest metin bölümünün varsayılanı yoktur */
function bolum(s: HomeSectionConfig): HomeSectionConfig {
  const { en, ...sec } = s;
  const temel = { ...sec, eyebrow: undefined, title: undefined, description: undefined, body: undefined, ctaLabel: undefined };
  if (s.type !== 'text') return { ...temel, ...en };
  return en?.title || en?.body ? { ...temel, ...en } : { ...sec, dil: 'tr' };
}

export function ingilizceSite(c: SiteConfig, t: MenuT): SiteConfig {
  const f = c.footer;
  return {
    ...c,
    header: { ...c.header, ...(c.header.cta ? { cta: baglanti(c.header.cta, t) } : {}) },
    navigation: c.navigation && c.navigation.map((i) => ({ ...baglanti(i, t), children: i.children.map((x) => baglanti(x, t)) })),
    home: c.home && { sections: c.home.sections.map(bolum) },
    footer: {
      ...f,
      about: f.en?.about ?? f.about,
      copyright: f.en?.copyright,
      ...(f.columns
        ? {
            columns: f.columns.map((k) => {
              const { metin, dil } = etiket(k.title, k.en, t);
              return { ...k, title: metin, ...(dil ? { dil } : {}), links: k.links.map((l) => baglanti(l, t)) };
            }),
          }
        : {}),
    },
    // Sayfanın ofisçe değiştirilen başlığı ve arama motoru metni Türkçedir; görünürlük kararı kalır
    pages: Object.fromEntries(Object.entries(c.pages).map(([k, p]) => [k, { visible: p!.visible }])),
  };
}

/** Alt bilgideki tanıtım satırının dili: İngilizcesi yazılmadıysa slogan ya da tanıtım Türkçedir */
export const altBilgiDili = (c: Pick<SiteConfig, 'footer'>, locale: string): 'tr' | undefined => (locale === 'tr' || c.footer.en?.about ? undefined : 'tr');

/**
 * Ofis ayarlarındaki serbest metinler cümle içinde kullanılır ("… Çankaya ve Ankara genelinde"). İngilizce sayfada hizmet bölgesi
 * yerine ofisin ilçe ve ili (özel ad) yazılır; Türkçe ana görsel başlığı ve alt başlığı yerine İngilizce varsayılan görünür.
 */
export function ingilizceAyarlar(s: OrgSettings): OrgSettings {
  return { ...s, service_area: [s.address_district, s.address_city].filter(Boolean).join(', ') || null, hero_title: null, hero_subtitle: null };
}
