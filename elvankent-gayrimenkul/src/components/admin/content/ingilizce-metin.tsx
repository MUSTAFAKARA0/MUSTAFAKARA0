import { Panel } from '@/components/panel/ui';
import { IngilizceForm } from '@/components/admin/content/ingilizce-form';
import { getCeviriPaneli } from '@/modules/content/admin-ceviri';
import type { CeviriTuru } from '@/modules/content/ceviri';
import type { OrgContext } from '@/platform/auth/session';

/** İçerik düzenleme ekranlarının altındaki isteğe bağlı "İngilizce" bölümü; ofisin İngilizcesi kapalıysa hiç çizilmez */
export async function IngilizceMetin({ ctx, tur, id, className = 'mt-6' }: { ctx: OrgContext; tur: CeviriTuru; id: string; className?: string }) {
  const veri = await getCeviriPaneli(ctx, tur, id);
  if (!veri) return null;
  return (
    <Panel
      id="ingilizce"
      title="İngilizce (isteğe bağlı)"
      description="Sitenizin /en sayfasında görünür. Boş bırakırsanız orada Türkçe metin gösterilir. Kaydettiğinizde sitede hemen görünür."
      className={className}
    >
      <IngilizceForm tur={tur} id={id} kayit={veri.kayit} sorular={veri.sorular} eskidi={veri.eskidi} />
    </Panel>
  );
}
