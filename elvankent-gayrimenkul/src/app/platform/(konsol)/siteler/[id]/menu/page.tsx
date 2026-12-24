import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { NavigationForm } from '@/components/site-editor/structure-forms';
import { defaultNavigation } from '@/site-config/defaults';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.menu');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/menu'>) {
  await konsolDili();
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  return (
    <PanelSozluk moduller={SITE_FORMU_MODULLERI}>
      <NavigationForm initial={site.draft.navigation} defaults={defaultNavigation()} english={site.draft.header.languages.includes('en')} />
    </PanelSozluk>
  );
}
