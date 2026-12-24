import { useT } from '#i18n';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { useFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';

/**
 * Canlı ↔ taslak durumu (KARAY Site Kontrol Merkezi ve ofis /admin/site ortak): kullanıcı neyin
 * yayında olduğunu düşünmek zorunda kalmaz. Sunucu bileşenidir; istemciye JS göndermez.
 */
export function SiteStatusCards({
  live,
  version,
  publishedAt,
  hasUnpublishedChanges,
  pendingLabels,
}: {
  live: boolean;
  version: number;
  publishedAt: string | null;
  hasUnpublishedChanges: boolean;
  pendingLabels: string[];
}) {
  const t = useT(SITE_YONETIMI);
  const { formatRelativeDate } = useFormat();
  return (
    <div className="mb-4 grid gap-2 sm:grid-cols-2" data-testid="site-status">
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
        <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', live ? 'bg-emerald-500' : 'bg-amber-500')} aria-hidden />
        <div className="min-w-0 text-[13.5px]">
          <p className="font-semibold text-foreground">{t('canliSite', { surum: version > 0 ? t('surum', { surum: version }) : t('varsayilanGorunum') })}</p>
          <p className="text-muted-foreground">{t('canliDurum', { yayin: publishedAt ? t('sonYayin', { tarih: formatRelativeDate(publishedAt) }) : t('yayinYok') })}</p>
        </div>
      </div>
      <div className={cn('flex items-start gap-3 rounded-2xl border px-4 py-3', hasUnpublishedChanges ? 'border-amber-300 bg-amber-50' : 'border-border bg-surface')}>
        <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', hasUnpublishedChanges ? 'bg-amber-500' : 'bg-border-strong')} aria-hidden />
        <div className="min-w-0 text-[13.5px]">
          <p className={cn('font-semibold', hasUnpublishedChanges ? 'text-amber-900' : 'text-foreground')}>
            {hasUnpublishedChanges ? t('taslakVar') : t('taslakAyni')}
          </p>
          <p className={hasUnpublishedChanges ? 'text-amber-900/80' : 'text-muted-foreground'}>
            {hasUnpublishedChanges
              ? t('taslakBolumler', { bolumler: pendingLabels.length ? pendingLabels.join(', ') : t('bolumler') })
              : t('taslakAciklama')}
          </p>
        </div>
      </div>
    </div>
  );
}
