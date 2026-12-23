import type { Metadata } from 'next';
import { AdminPageHeader } from '@/components/panel/ui';
import { FamilyCatalogAdmin } from '@/components/platform/site/family-catalog-admin';
import { disabledFamilies, familyUsage } from '@/modules/platform/design-access';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { FAMILY_META } from '@/site-factory/catalog-meta';
import { DESIGN_FAMILIES, familyParts } from '@/site-factory/families';
import { PALETTES } from '@/theme-engine/palettes';
import { resolveStyle, THEMES } from '@/theme-engine/themes';
import { FONT_CATALOG } from '@/theme-engine/typography/catalog';

export const metadata: Metadata = { title: 'Tasarım kataloğu' };

/** KARAY › Tasarım kataloğu: bütün aileler; global açma/kapama (kullanan sitelerin yayını değişmez) */
export default async function DesignCatalogPage() {
  const session = await requireSuperAdminPage();
  const [global, usedBy] = await Promise.all([disabledFamilies(session.supabase), familyUsage(session.supabase)]);
  const families = DESIGN_FAMILIES.map((f) => {
    const theme = THEMES[f.theme];
    const p = PALETTES.find((x) => x.id === f.palette)!;
    return {
      id: f.id,
      name: f.name,
      description: f.description,
      audience: f.audience,
      swatch: [p.tokens.primary, p.tokens.accent, p.tokens.background, p.tokens.text],
      headingName: FONT_CATALOG[f.typography?.heading ?? theme.fonts.heading].name,
      heading: f.typography?.heading ?? theme.fonts.heading,
      bodyName: FONT_CATALOG[f.typography?.body ?? theme.fonts.body].name,
      parts: familyParts(f, resolveStyle({ theme: f.theme, style: f.style })),
      enabled: !global.disabled.has(f.id),
      sites: usedBy.get(f.id) ?? 0,
      meta: FAMILY_META[f.id],
    };
  });
  return (
    <>
      <AdminPageHeader
        title="Tasarım kataloğu"
        description="KARAYS'ın tasarım aileleri. Kapatılan aile yeni sitelerde ve ofis panellerinde seçenek olarak görünmez; o aileyi kullanan sitelerin yayındaki görünümü değişmez."
        back={{ href: '/platform/siteler', label: 'Web Siteleri' }}
      />
      <FamilyCatalogAdmin available={global.available} families={families} />
    </>
  );
}
