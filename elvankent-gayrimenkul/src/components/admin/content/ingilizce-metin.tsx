import { getT } from '#i18n';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { Panel } from '@/components/panel/ui';
import { IngilizceForm } from '@/components/admin/content/ingilizce-form';
import { INGILIZCE_METIN_MODULLERI } from '@/i18n/panel-moduller';
import { INGILIZCE_METIN } from '@/i18n/tr/panel/ingilizce-metin';
import { getCeviriPaneli } from '@/modules/content/admin-ceviri';
import type { CeviriTuru } from '@/modules/content/ceviri';
import type { OrgContext } from '@/platform/auth/session';

/** İçerik düzenleme ekranlarının altındaki isteğe bağlı "İngilizce" bölümü; ofisin İngilizcesi kapalıysa hiç çizilmez */
export async function IngilizceMetin({ ctx, tur, id, className = 'mt-6' }: { ctx: OrgContext; tur: CeviriTuru; id: string; className?: string }) {
  const t = getT(INGILIZCE_METIN);
  const veri = await getCeviriPaneli(ctx, tur, id);
  if (!veri) return null;
  return (
    <Panel
      id="ingilizce"
      title={t('bolum')}
      description={t('bolumAciklama')}
      className={className}
    >
      <PanelSozluk moduller={INGILIZCE_METIN_MODULLERI}>
        <IngilizceForm tur={tur} id={id} kayit={veri.kayit} sorular={veri.sorular} eskidi={veri.eskidi} />
      </PanelSozluk>
    </Panel>
  );
}
