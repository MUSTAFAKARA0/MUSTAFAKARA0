import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { HomeForm } from '@/components/site-editor/structure-forms';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.anaSayfa');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/ana-sayfa'>) {
  await konsolDili();
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  return (
    <PanelSozluk moduller={SITE_FORMU_MODULLERI}>
      <HomeForm initial={site.draft.home?.sections ?? null} english={site.draft.header.languages.includes('en')} />
    </PanelSozluk>
  );
}
