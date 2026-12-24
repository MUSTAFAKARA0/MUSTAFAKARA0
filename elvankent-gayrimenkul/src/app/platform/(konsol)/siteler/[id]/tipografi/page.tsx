import { brandingUrl } from '@/modules/media/variants';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_TASARIMI_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { TypographyForm } from '@/components/site-editor/appearance-forms';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.tipografi');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/tipografi'>) {
  await konsolDili();
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  return (
    <PanelSozluk moduller={SITE_TASARIMI_MODULLERI}>
      <TypographyForm
        draft={site.draft}
        brand={{ primary_color: site.brand.primary_color, accent_color: site.brand.accent_color, logoUrl: brandingUrl(site.brand.logo_url), tagline: site.brand.tagline }}
        darkAllowed={site.overrides.dark_mode === true}
        name={site.brand.display_name}
      />
    </PanelSozluk>
  );
}
