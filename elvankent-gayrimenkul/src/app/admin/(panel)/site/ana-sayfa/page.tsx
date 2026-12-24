import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { HomeForm } from '@/components/site-editor/structure-forms';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'baslik.anaSayfa');

export default async function Page() {
  const { site } = await getOfficeSite();
  return (
    <PanelSozluk moduller={SITE_FORMU_MODULLERI}>
      <HomeForm initial={site.draft.home?.sections ?? null} english={site.draft.header.languages.includes('en')} />
    </PanelSozluk>
  );
}
