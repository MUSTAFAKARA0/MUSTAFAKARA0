import { getT } from '#i18n';
import { SITE_SIHIRBAZI_MODULLERI } from '@/i18n/panel-moduller';
import { planAdi } from '@/i18n/konsol-plan';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { KONSOL_SITELER } from '@/i18n/tr/konsol/siteler';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { SiteWizard, type WizardCatalog } from '@/components/platform/site-wizard/site-wizard';
import { tasarimMetni as ad } from '@/components/platform/site-wizard/tasarim-dili';
import { serverEnv } from '@/lib/server-env';
import { disabledFamilies } from '@/modules/platform/design-access';
import { listPlans } from '@/modules/platform/queries';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { FAMILY_META } from '@/site-factory/catalog-meta';
import { DESIGN_FAMILIES, familyParts, SURFACE_PART_LABELS } from '@/site-factory/families';
import { FIXED_SLOT_LABELS, VARIANT_LABELS } from '@/site-factory/labels';
import { SITE_TYPES } from '@/site-factory/site-types';
import { FONT_IDS } from '@/theme-engine/ids';
import { PALETTES } from '@/theme-engine/palettes';
import { resolveStyle, THEMES } from '@/theme-engine/themes';
import { FONT_CATALOG } from '@/theme-engine/typography/catalog';

export const generateMetadata = konsolBasligi(KONSOL_SITELER, 'yeni');

/** Seçenek adları: grup → kimlik → ad */
const secenekler = <G extends Record<string, Record<string, string>>>(gruplar: G) =>
  Object.fromEntries(Object.entries(gruplar).map(([g, m]) => [g, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, ad(`secenek.${g}.${k}`, v)]))])) as Record<keyof G, Record<string, string>>;

/**
 * YENİ SİTE OLUŞTUR (KARAY süper admin): site bilgileri → site tipi → tasarım ailesi →
 * tasarım seçenekleri → gerçek önizleme → onay ve oluşturma. Katalog verisi sunucuda
 * hazırlanır (yalnızca görüntülenecek alanlar); sihirbaz istemcide yalnızca manifest kurar.
 */
export default async function NewSitePage() {
  await konsolDili();
  const t = getT(KONSOL_SITELER);
  const session = await requireSuperAdminPage();
  const [plans, global] = await Promise.all([listPlans(session), disabledFamilies(session.supabase)]);
  const catalog: WizardCatalog = {
    siteTypes: SITE_TYPES.map((x) => ({ id: x.id, name: ad(`tip.${x.id}.ad`, x.name), description: ad(`tip.${x.id}.aciklama`, x.description), recommended: x.recommendedFamilies, required: x.requiredSections, excluded: x.excludedSections })),
    families: DESIGN_FAMILIES.map((f) => {
      const theme = THEMES[f.theme];
      const palette = PALETTES.find((p) => p.id === f.palette)!;
      const heading = f.typography?.heading ?? theme.fonts.heading;
      const body = f.typography?.body ?? theme.fonts.body;
      const style = resolveStyle({ theme: f.theme, style: f.style });
      return {
        id: f.id,
        name: ad(`aile.${f.id}.ad`, f.name),
        description: ad(`aile.${f.id}.aciklama`, f.description),
        audience: ad(`aile.${f.id}.kime`, f.audience),
        palette: f.palette,
        swatch: [palette.tokens.primary, palette.tokens.accent, palette.tokens.background, palette.tokens.text],
        fonts: { heading, body, headingName: FONT_CATALOG[heading].name, bodyName: FONT_CATALOG[body].name },
        defaults: { theme: f.theme, hero: style.hero, header: style.headerLayout, card: style.card, cardLayout: style.cardLayout, footer: style.footerLayout, motion: style.motion },
        parts: familyParts(f, style),
        surfaces: Object.fromEntries(Object.entries(f.style.slots ?? {}).flatMap(([k, v]) => (typeof v === 'string' && SURFACE_PART_LABELS[k]?.[v] ? [[k, ad(`yuzey.${k}.${v}`, SURFACE_PART_LABELS[k][v])]] : []))),
        disabled: global.disabled.has(f.id),
        meta: FAMILY_META[f.id],
        dark: palette.scheme === 'dark',
      };
    }),
    palettes: PALETTES.filter((p) => p.scheme === 'light').map((p) => ({ id: p.id, name: ad(`palet.${p.id}`, p.name), swatch: [p.tokens.primary, p.tokens.accent, p.tokens.background] })),
    fonts: FONT_IDS.map((id) => ({ id, name: FONT_CATALOG[id].name, kind: FONT_CATALOG[id].kind })),
    variantLabels: { ...secenekler(VARIANT_LABELS), theme: Object.fromEntries(Object.values(THEMES).map((x) => [x.id, ad(`tema.${x.id}`, x.name)])) },
    fixedSlots: FIXED_SLOT_LABELS.map(([k, etiket, deger]) => [k, ad(`parca.${k}.ad`, etiket), ad(`parca.${k}.deger`, deger)]),
    plans: plans.map((p) => ({ id: p.id, name: planAdi(getT(KONSOL_KABUK), p) })),
    rootDomain: serverEnv.platformRootDomain || null,
  };
  return (
    <>
      <AdminPageHeader
        title={t('yeni')}
        description={t('yeniAciklama')}
        back={{ href: '/platform/siteler', label: getT(KONSOL_KABUK)('bolum.siteler') }}
      />
      <PanelSozluk moduller={SITE_SIHIRBAZI_MODULLERI}>
        <SiteWizard catalog={catalog} />
      </PanelSozluk>
    </>
  );
}
