import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { Panel } from '@/components/panel/ui';
import { RevisionList } from '@/components/site-editor/revision-list';
import { rollbackOfficeSite } from '@/app/actions/admin-site';
import { listRevisions } from '@/site-editor/service';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'baslik.gecmis');

/** Yayın sürümleri: ofis kendi sitesinin önceki sürümüne dönebilir (RLS: yalnızca kendi ofisi) */
export default async function Page() {
  const t = await panelT(SITE_YONETIMI);
  const { ctx, site } = await getOfficeSite();
  const rows = await listRevisions(ctx.supabase, ctx.org.id);
  return (
    <Panel title={t('yayinSurumleri')} description={t('yayinSurumleriAciklama')} bodyClassName="p-0 sm:p-0">
      <RevisionList rows={rows} currentVersion={site.version} rollback={rollbackOfficeSite} />
    </Panel>
  );
}
