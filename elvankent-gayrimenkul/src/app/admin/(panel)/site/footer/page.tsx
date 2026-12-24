import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { FooterForm } from '@/components/site-editor/structure-forms';
import { defaultFooterColumns } from '@/site-config/defaults';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'baslik.footer');

export default async function Page() {
  const { site } = await getOfficeSite();
  return (
    <PanelSozluk moduller={SITE_FORMU_MODULLERI}>
      <FooterForm initial={site.draft.footer} defaults={defaultFooterColumns()} english={site.draft.header.languages.includes('en')} />
    </PanelSozluk>
  );
}
