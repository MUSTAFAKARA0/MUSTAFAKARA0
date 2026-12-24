import { useT } from '#i18n';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { History, RotateCcw } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { EmptyPanel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { useFormat } from '@/hooks/use-format';
import type { ActionResult } from '@/platform/actions';

/** Geri yüklemede veritabanının yazdığı not (site_rollback): "Sürüm 3 geri yüklendi". Kullanıcının yazdığı not olduğu gibi kalır */
function surumNotu(note: string, t: T<typeof SITE_YONETIMI.tr>): string {
  const surum = /\d+/.exec(note)?.[0];
  return surum && note === trCevirici(SITE_YONETIMI)('geriYukleNotu', { surum }) ? t('geriYukleNotu', { surum }) : note;
}

/**
 * Yayın sürümleri ve geri yükleme (KARAY Site Kontrol Merkezi ve ofis /admin/site ortak).
 * `rollback` sunucuda bağlanmış bir sunucu işlemidir (KARAY: rollbackSite.bind(null, orgId);
 * ofis: rollbackOfficeSite — organizasyon oturumdan). Geri yükleme seçilen sürümü yeni sürüm
 * olarak yayınlar; geçmiş silinmez.
 */
export function RevisionList({
  rows,
  currentVersion,
  publisher,
  rollback,
}: {
  rows: { version: number; note: string | null; created_at: string }[];
  currentVersion: number;
  publisher?: Map<number, string>;
  rollback: (version: number) => Promise<ActionResult<{ version: number }>>;
}) {
  const t = useT(SITE_YONETIMI);
  const { formatDateTime } = useFormat();
  if (rows.length === 0) return <EmptyPanel icon={History} title={t('surumYok')} description={t('surumYokAciklama')} />;
  return (
    <ol className="divide-y divide-border" data-testid="site-revisions">
      {rows.map((r) => (
        <li key={r.version} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <span className="numeric flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-[13px] font-bold">v{r.version}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold">
              {(r.note && surumNotu(r.note, t)) || t('notYok')}
              {r.version === currentVersion && (
                <Badge variant="success" className="ml-2 align-middle">
                  {t('yayinda')}
                </Badge>
              )}
            </p>
            <p className="text-[12.5px] text-muted-foreground">
              {formatDateTime(r.created_at)}
              {publisher?.get(r.version) ? ` · ${publisher.get(r.version)}` : ''}
            </p>
          </div>
          {r.version !== currentVersion && (
            <ActionButton
              size="xs"
              confirm={{
                title: t('geriYukleBaslik', { surum: r.version }),
                description: t('geriYukleAciklama'),
                confirmLabel: t('geriYukle'),
              }}
              action={rollback.bind(null, r.version)}
            >
              <RotateCcw /> {t('geriYukle')}
            </ActionButton>
          )}
        </li>
      ))}
    </ol>
  );
}
