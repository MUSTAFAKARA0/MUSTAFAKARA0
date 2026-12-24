import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { MARKA_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { BrandForm } from '@/components/site-editor/brand-form';
import { brandValues } from '@/site-editor/brand-values';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'baslik.iletisim');

/** İletişim ve sosyal medya (marka taslağının iletişim alanları) */
export default async function Page() {
  const { site } = await getOfficeSite();
  return (
    <PanelSozluk moduller={MARKA_MODULLERI}>
      <BrandForm groups={['contact', 'social']} initial={brandValues(site.brand)} pendingFields={Object.keys(site.draft.brand)} />
    </PanelSozluk>
  );
}
