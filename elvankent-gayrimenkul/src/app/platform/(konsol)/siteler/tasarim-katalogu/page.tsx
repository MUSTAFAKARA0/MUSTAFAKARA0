import { getT } from '#i18n';
import { KONSOL_SAYFALARI } from '@/i18n/tr/konsol/sayfalar';
import { AdminPageHeader } from '@/components/panel/ui';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { TASARIM_KATALOGU_MODULLERI } from '@/i18n/panel-moduller';
import { aileAyrintisi, parcaMetni, tasarimMetni } from '@/site-editor/tasarim-metni';
import { FamilyCatalogAdmin } from '@/components/platform/site/family-catalog-admin';
import { disabledFamilies, familyUsage } from '@/modules/platform/design-access';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { FAMILY_META } from '@/site-factory/catalog-meta';
import { DESIGN_FAMILIES, familyParts } from '@/site-factory/families';
import { PALETTES } from '@/theme-engine/palettes';
import { resolveStyle, THEMES } from '@/theme-engine/themes';
import { FONT_CATALOG } from '@/theme-engine/typography/catalog';

export const generateMetadata = konsolBasligi(KONSOL_SAYFALARI, 'katalog.baslik');

/** KARAY › Tasarım kataloğu: bütün aileler; global açma/kapama (kullanan sitelerin yayını değişmez) */
export default async function DesignCatalogPage() {
  await konsolDili();
  const t = getT(KONSOL_SAYFALARI);
  const session = await requireSuperAdminPage();
  const [global, usedBy] = await Promise.all([disabledFamilies(session.supabase), familyUsage(session.supabase)]);
  const families = DESIGN_FAMILIES.map((f) => {
    const theme = THEMES[f.theme];
    const p = PALETTES.find((x) => x.id === f.palette)!;
    return {
      id: f.id,
      name: tasarimMetni(`aile.${f.id}.ad`, f.name),
      description: tasarimMetni(`aile.${f.id}.aciklama`, f.description),
      audience: tasarimMetni(`aile.${f.id}.kime`, f.audience),
      swatch: [p.tokens.primary, p.tokens.accent, p.tokens.background, p.tokens.text],
      headingName: FONT_CATALOG[f.typography?.heading ?? theme.fonts.heading].name,
      heading: f.typography?.heading ?? theme.fonts.heading,
      bodyName: FONT_CATALOG[f.typography?.body ?? theme.fonts.body].name,
      parts: familyParts(f, resolveStyle({ theme: f.theme, style: f.style }), parcaMetni),
      enabled: !global.disabled.has(f.id),
      sites: usedBy.get(f.id) ?? 0,
      meta: aileAyrintisi(f.id, FAMILY_META[f.id]),
    };
  });
  return (
    <>
      <AdminPageHeader
        title={t('katalog.baslik')}
        description={t('katalog.aciklama')}
        back={{ href: '/platform/siteler', label: t('katalog.siteler') }}
      />
      <PanelSozluk moduller={TASARIM_KATALOGU_MODULLERI}>
        <FamilyCatalogAdmin available={global.available} families={families} />
      </PanelSozluk>
    </>
  );
}
