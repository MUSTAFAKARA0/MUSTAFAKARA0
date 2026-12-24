import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { SeoForm } from '@/components/site-editor/structure-forms';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'baslik.seo');

/** Sitenin genel SEO ayarları (taslak). Yönlendirmeler ve sayfa bazlı SEO kayıtları /admin/seo'dadır. */
export default async function Page() {
  const { site } = await getOfficeSite();
  return (
    <PanelSozluk moduller={SITE_FORMU_MODULLERI}>
      <SeoForm
        initial={site.draft.seo}
        fallback={{ title: site.brand.display_name, description: site.brand.description ?? '' }}
      />
    </PanelSozluk>
  );
}
