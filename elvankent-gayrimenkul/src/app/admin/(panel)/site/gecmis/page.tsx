import type { Metadata } from 'next';
import { Panel } from '@/components/panel/ui';
import { RevisionCompare } from '@/components/site-editor/revision-compare';
import { RevisionList } from '@/components/site-editor/revision-list';
import { rollbackOfficeSite } from '@/app/actions/admin-site';
import { listRevisions } from '@/site-editor/service';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const metadata: Metadata = { title: 'Geçmiş · Site yönetimi' };

const BASE = '/admin/site/gecmis';

/** Yayın sürümleri: ofis kendi sitesinin sürümlerini karşılaştırabilir ve öncekine dönebilir (RLS: yalnızca kendi ofisi) */
export default async function Page({ searchParams }: PageProps<'/admin/site/gecmis'>) {
  const [{ ctx, site }, query] = await Promise.all([getOfficeSite(), searchParams]);
  const rows = await listRevisions(ctx.supabase, ctx.org.id);
  return (
    <div className="space-y-6">
      <RevisionCompare
        db={ctx.supabase}
        orgId={ctx.org.id}
        settings={site.settings}
        rows={rows}
        currentVersion={site.version}
        hasUnpublishedChanges={site.hasUnpublishedChanges}
        base={BASE}
        query={query}
      />
      <Panel title="Yayın sürümleri" description="Her yayın yeni bir sürüm oluşturur. Geri yükleme, seçilen sürümü yeni bir sürüm olarak yayınlar; geçmiş silinmez." bodyClassName="p-0 sm:p-0">
        <RevisionList rows={rows} currentVersion={site.version} rollback={rollbackOfficeSite} base={BASE} />
      </Panel>
    </div>
  );
}
