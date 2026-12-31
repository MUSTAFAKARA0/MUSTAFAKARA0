import { GitCompareArrows, History, RotateCcw } from 'lucide-react';
import Link from '@/components/common/intent-link';
import { ActionButton } from '@/components/panel/action-controls';
import { EmptyPanel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { previousCompareHref } from '@/components/site-editor/revision-compare';
import { formatDateTime } from '@/lib/format';
import type { ActionResult } from '@/platform/actions';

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
  base,
}: {
  rows: { version: number; note: string | null; created_at: string }[];
  currentVersion: number;
  publisher?: Map<number, string>;
  rollback: (version: number) => Promise<ActionResult<{ version: number }>>;
  /** Geçmiş sayfasının adresi ("Farkı gör" bağlantısı) */
  base: string;
}) {
  if (rows.length === 0) return <EmptyPanel icon={History} title="Henüz yayın yok" description="İlk yayından sonra sürümler burada listelenir." />;
  return (
    <ol className="divide-y divide-border" data-testid="site-revisions">
      {rows.map((r) => (
        <li key={r.version} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <span className="numeric flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-[13px] font-bold">v{r.version}</span>
          {/* Telefonda düğmeler alt satıra iner; not ve "Yayında" rozeti daralmaz */}
          <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
            <p className="truncate text-[14px] font-semibold">
              {r.note || 'Not eklenmemiş'}
              {r.version === currentVersion && (
                <Badge variant="success" className="ml-2 align-middle">
                  Yayında
                </Badge>
              )}
            </p>
            <p className="text-[12.5px] text-muted-foreground">
              {formatDateTime(r.created_at)}
              {publisher?.get(r.version) ? ` · ${publisher.get(r.version)}` : ''}
            </p>
          </div>
          {r.version > 1 && (
            <Button asChild size="xs" variant="ghost">
              <Link href={previousCompareHref(base, r.version)} aria-label={`Farkı gör: Sürüm ${r.version} ile önceki sürüm`}>
                <GitCompareArrows /> Farkı gör
              </Link>
            </Button>
          )}
          {r.version !== currentVersion && (
            <ActionButton
              size="xs"
              confirm={{
                title: `Sürüm ${r.version} geri yüklensin mi?`,
                description: 'Bu sürüm canlı siteye alınır ve yeni sürüm olarak kaydedilir. Taslaktaki yayınlanmamış değişiklikler bu sürümle değiştirilir.',
                confirmLabel: 'Geri yükle',
              }}
              action={rollback.bind(null, r.version)}
            >
              <RotateCcw /> Geri yükle
            </ActionButton>
          )}
        </li>
      ))}
    </ol>
  );
}
