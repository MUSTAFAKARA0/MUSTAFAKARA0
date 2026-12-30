'use client';

import Link from '@/components/common/intent-link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition, type ReactNode } from 'react';
import { toast } from '@/components/ui/toast';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Eye,
  ExternalLink,
  FileText,
  Heart,
  MoreHorizontal,
  PencilLine,
  QrCode,
  Rocket,
  Star,
  StarOff,
  Trash2,
  X,
} from 'lucide-react';
import { ListingStatusBadge, Th } from '@/components/panel/ui';
import { MediaImage } from '@/components/common/media-image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { bulkPropertyAction, duplicateProperty, type BulkAction, type BulkResult } from '@/app/actions/admin-properties';
import { formatListingPrice, formatNumber, formatRelativeDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { missingInfoText } from '@/modules/properties/missing-info';
import { LISTING_TYPE_LABELS } from '@/modules/properties/constants';
import type { AdminListRow } from '@/modules/properties/admin-queries';
import { listingSiteLink, SITE_ADDRESS_MISSING_NOTE } from '@/modules/properties/site-links';

interface Permissions {
  publish: boolean;
  delete: boolean;
  create: boolean;
  pdf: boolean;
  /** Yalnız site ve ilan kipi: etkileşim sayıları gösterilmez */
  siteOnly: boolean;
}

/**
 * Ofisin kendi site adresi yokken kapalı menü satırı. `disabled` verilmez: Radix onu klavye gezinmesinden çıkarır;
 * aria-disabled ile satır odaklanabilir kalır, seçilince bir şey yapmaz ve nedeni satırın içinde okunur.
 */
function AddressMissingItem({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <DropdownMenuItem aria-disabled onSelect={(e) => e.preventDefault()} className="cursor-default items-start text-muted-foreground">
      {icon}
      <span>
        {label}
        <span className="block text-[12px] leading-tight">{SITE_ADDRESS_MISSING_NOTE}</span>
      </span>
    </DropdownMenuItem>
  );
}

const ACTION_LABELS: Record<BulkAction, { verb: string; done: string }> = {
  publish: { verb: 'Yayınla', done: 'yayınlandı' },
  archive: { verb: 'Arşivle', done: 'arşivlendi' },
  feature: { verb: 'Öne çıkar', done: 'öne çıkarıldı' },
  unfeature: { verb: 'Öne çıkarmayı kaldır', done: 'öne çıkanlardan kaldırıldı' },
  delete: { verb: 'Çöpe taşı', done: 'çöp kutusuna taşındı' },
  restore: { verb: 'Geri yükle', done: 'geri yüklendi' },
  purge: { verb: 'Kalıcı olarak sil', done: 'kalıcı olarak silindi' },
};

const CONFIRM: Partial<Record<BulkAction, { title: string; description: string; destructive?: boolean }>> = {
  delete: {
    title: 'Seçili ilanlar çöp kutusuna taşınsın mı?',
    description: 'İlanlar sitede yayından kalkar. Çöp kutusundan istediğiniz zaman geri yükleyebilirsiniz.',
  },
  purge: {
    title: 'Seçili ilanlar kalıcı olarak silinsin mi?',
    description: 'İlan bilgileri, fotoğrafları ve istatistikleri kalıcı olarak silinir. Bu işlem geri alınamaz.',
    destructive: true,
  },
  archive: {
    title: 'Seçili ilanlar arşivlensin mi?',
    description: 'Arşivlenen ilanlar sitede görünmez; daha sonra yeniden yayınlayabilirsiniz.',
  },
};

function RowMenu({
  row,
  trash,
  siteBase,
  perms,
  onAction,
  onDuplicate,
}: {
  row: AdminListRow;
  trash: boolean;
  /** KT-01 · ofisin kendi site adresi; yoksa null */
  siteBase: string | null;
  perms: Permissions;
  onAction: (ids: string[], action: BulkAction) => void;
  onDuplicate: (id: string) => void;
}) {
  // Çöp kutusundaki ilan sitede görünmez: önizleme bağlantısı verilir (önceki davranış)
  const siteLink = listingSiteLink(siteBase, row.deletedAt ? { ...row, status: 'draft' } : row);
  const isPublic = siteLink.kind === 'public';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="max-md:size-11" aria-label={`${row.title} için işlemler`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        {!trash && (
          <DropdownMenuItem asChild>
            <Link href={`/admin/ilanlar/${row.id}`}>
              <PencilLine /> Düzenle
            </Link>
          </DropdownMenuItem>
        )}
        {siteLink.href ? (
          <DropdownMenuItem asChild>
            <a href={siteLink.href} target="_blank" rel="noopener noreferrer">
              {isPublic ? <ExternalLink /> : <Eye />} {isPublic ? 'Sitede görüntüle' : 'Önizle'}
            </a>
          </DropdownMenuItem>
        ) : (
          <AddressMissingItem icon={isPublic ? <ExternalLink /> : <Eye />} label={isPublic ? 'Sitede görüntüle' : 'Önizle'} />
        )}
        {!trash && perms.create && (
          <DropdownMenuItem onSelect={() => onDuplicate(row.id)}>
            <Copy /> Kopyasını oluştur
          </DropdownMenuItem>
        )}
        {!trash && !siteLink.href && (
          <AddressMissingItem icon={<QrCode />} label="QR kodu indir" />
        )}
        {!trash && siteLink.href && (
          <DropdownMenuItem asChild>
            <a href={`/api/admin/properties/${row.id}/qr?format=png`} download={`${row.referenceNo}-qr.png`}>
              <QrCode /> QR kodu indir
            </a>
          </DropdownMenuItem>
        )}
        {!trash && perms.pdf && (
          <DropdownMenuItem asChild>
            <a href={`/admin/ilanlar/${row.id}/brosur`} target="_blank" rel="noopener noreferrer">
              <FileText /> PDF broşür
            </a>
          </DropdownMenuItem>
        )}
        {perms.delete && <DropdownMenuSeparator />}
        {perms.delete && !trash && (
          <DropdownMenuItem destructive onSelect={() => onAction([row.id], 'delete')}>
            <Trash2 /> Çöpe taşı
          </DropdownMenuItem>
        )}
        {perms.delete && trash && (
          <>
            <DropdownMenuItem onSelect={() => onAction([row.id], 'restore')}>
              <ArchiveRestore /> Geri yükle
            </DropdownMenuItem>
            <DropdownMenuItem destructive onSelect={() => onAction([row.id], 'purge')}>
              <Trash2 /> Kalıcı olarak sil
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Thumb({ row }: { row: AdminListRow }) {
  return (
    <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-surface-muted sm:size-16">
      {row.cover && <MediaImage media={row.cover} alt="" fill sizes="64px" className="object-cover" />}
    </span>
  );
}

export function ListingsTable({
  rows,
  trash,
  perms,
  siteBase,
}: {
  rows: AdminListRow[];
  trash: boolean;
  perms: Permissions;
  /** KT-01 · ofisin kendi site adresi; yoksa null */
  siteBase: string | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ ids: string[]; action: BulkAction } | null>(null);
  const [missingConfirm, setMissingConfirm] = useState<{ ids: string[]; action: BulkAction; items: NonNullable<BulkResult['missingInfo']> } | null>(null);
  const [failures, setFailures] = useState<{ result: BulkResult; action: BulkAction } | null>(null);
  const [pending, startTransition] = useTransition();
  const titles = useMemo(() => new Map(rows.map((r) => [r.id, `${r.referenceNo} · ${r.title}`])), [rows]);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function run(ids: string[], action: BulkAction, missingSeen = false) {
    const res = await bulkPropertyAction(ids, action, missingSeen);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    if (res.data.missingInfo) {
      setMissingConfirm({ ids, action, items: res.data.missingInfo });
      return true;
    }
    const { done, failed } = res.data;
    if (done > 0) toast.success(`${done} ilan ${ACTION_LABELS[action].done}.`);
    if (failed.length > 0) setFailures({ result: res.data, action });
    setSelected(new Set());
    startTransition(() => router.refresh());
    return true;
  }

  function request(ids: string[], action: BulkAction) {
    if (CONFIRM[action]) setConfirm({ ids, action });
    else void run(ids, action);
  }

  async function duplicate(id: string) {
    const res = await duplicateProperty(id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if (res.warning) toast.warning(res.warning);
    else toast.success(res.message ?? 'İlan kopyalandı.');
    router.push(`/admin/ilanlar/${res.data.id}`);
  }

  const bulkActions: BulkAction[] = trash
    ? perms.delete
      ? ['restore', 'purge']
      : []
    : [...(perms.publish ? (['publish', 'archive', 'feature', 'unfeature'] as BulkAction[]) : []), ...(perms.delete ? (['delete'] as BulkAction[]) : [])];

  return (
    <>
      {/* Masaüstü tablo */}
      <div className={cn('hidden md:block', pending && 'opacity-60 transition-opacity')}>
        <table className="data-table w-full border-collapse text-left text-[14px]">
          <caption className="sr-only">İlan listesi</caption>
          <thead>
            <tr className="border-b border-border bg-surface-muted/50">
              <th scope="col" className="w-12 px-4 py-3">
                {bulkActions.length > 0 && (
                  <input
                    type="checkbox"
                    aria-label="Sayfadaki tüm ilanları seç"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
                    className="size-6 cursor-pointer rounded-[6px] accent-[var(--primary)]"
                  />
                )}
              </th>
              <Th className="w-[44%] px-2">İlan</Th>
              <Th className="px-3">Durum</Th>
              <Th className="px-3 text-right">Fiyat</Th>
              <Th className="hidden px-3 xl:table-cell">Konum</Th>
              {/* Yalnız site ve ilan kipinde sayaç yazılmaz */}
              {!perms.siteOnly && <Th className="hidden px-3 lg:table-cell">Etkileşim</Th>}
              <Th className="px-3">{trash ? 'Silinme' : 'Güncelleme'}</Th>
              <th scope="col" className="w-12 px-3 py-3">
                <span className="sr-only">İşlemler</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={cn('border-b border-border last:border-0 hover:bg-surface-muted/60', selected.has(row.id) && 'bg-primary-soft/50 shadow-[inset_3px_0_0_var(--primary)]')}>
                <td className="px-4 py-3">
                  {bulkActions.length > 0 && (
                    <input
                      type="checkbox"
                      aria-label={`${row.title} seç`}
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                      className="size-6 cursor-pointer rounded-[6px] accent-[var(--primary)]"
                    />
                  )}
                </td>
                <td className="px-2 py-3">
                  <div className="flex items-center gap-3.5">
                    <Thumb row={row} />
                    <div className="min-w-0">
                      {trash ? (
                        <span className="line-clamp-2 font-semibold">{row.title}</span>
                      ) : (
                        <Link href={`/admin/ilanlar/${row.id}`} className="line-clamp-2 font-semibold hover:underline">
                          {row.title}
                        </Link>
                      )}
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted-foreground">
                        <span className="numeric">{row.referenceNo}</span>
                        <span>
                          {LISTING_TYPE_LABELS[row.listingType]} · {row.typeName}
                        </span>
                        <span>{row.photos} fotoğraf</span>
                      </span>
                      {/* Rozet satırı her satırda ayrı ve aynı yükseklikte: "Demo" hep solda, "Öne çıkan" onun yanında */}
                      <span className="mt-1 flex min-h-[22px] items-center gap-1.5">
                        {row.isDemo && <Badge variant="neutral">Demo</Badge>}
                        {row.isFeatured && (
                          <Badge variant="accent-soft">
                            <Star /> Öne çıkan
                          </Badge>
                        )}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <ListingStatusBadge status={row.status} deleted={Boolean(row.deletedAt)} />
                  {row.closedNote && <span className="mt-1 block max-w-[9.5rem] text-[12px] leading-tight text-muted-foreground">{row.closedNote}</span>}
                </td>
                <td className="numeric px-3 py-3 text-right font-semibold whitespace-nowrap">{formatListingPrice(row.price, row.currency, row.listingType)}</td>
                <td className="hidden px-3 py-3 text-[13px] text-muted-foreground xl:table-cell">{row.location || '—'}</td>
                {!perms.siteOnly && (
                  <td className="hidden px-3 py-3 text-[13px] text-muted-foreground lg:table-cell">
                    <span className="numeric inline-flex items-center gap-3">
                      <span className="inline-flex items-center gap-1" title="Görüntülenme">
                        <Eye className="size-3.5" aria-hidden /> {formatNumber(row.views)}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Favori">
                        <Heart className="size-3.5" aria-hidden /> {formatNumber(row.favorites)}
                      </span>
                    </span>
                  </td>
                )}
                <td className="px-3 py-3 text-[13px] whitespace-nowrap text-muted-foreground">{formatRelativeDate(row.deletedAt ?? row.updatedAt)}</td>
                <td className="px-3 py-3">
                  <RowMenu row={row} trash={trash} siteBase={siteBase} perms={perms} onAction={request} onDuplicate={duplicate} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobil kartlar */}
      <ul className={cn('divide-y divide-border md:hidden', pending && 'opacity-60')}>
        {rows.map((row) => (
          <li key={row.id} className={cn('flex items-start gap-3 px-4 py-4', selected.has(row.id) && 'bg-primary-soft/40')}>
            {bulkActions.length > 0 && (
              <input
                type="checkbox"
                aria-label={`${row.title} seç`}
                checked={selected.has(row.id)}
                onChange={() => toggle(row.id)}
                className="mt-1 size-6 shrink-0 cursor-pointer accent-[var(--primary)]"
              />
            )}
            <Thumb row={row} />
            <div className="min-w-0 flex-1">
              {trash ? (
                <p className="line-clamp-2 text-[14px] font-semibold">{row.title}</p>
              ) : (
                <Link href={`/admin/ilanlar/${row.id}`} className="line-clamp-2 text-[14px] font-semibold">
                  {row.title}
                </Link>
              )}
              <p className="numeric mt-0.5 text-[12.5px] text-muted-foreground">
                {row.referenceNo} · {formatListingPrice(row.price, row.currency, row.listingType)}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <ListingStatusBadge status={row.status} deleted={Boolean(row.deletedAt)} />
                {row.isDemo && <Badge variant="neutral">Demo</Badge>}
                {row.isFeatured && <Badge variant="accent-soft">Öne çıkan</Badge>}
                {row.closedNote && <span className="text-[12px] text-muted-foreground">{row.closedNote}</span>}
              </div>
            </div>
            <RowMenu row={row} trash={trash} siteBase={siteBase} perms={perms} onAction={request} onDuplicate={duplicate} />
          </li>
        ))}
      </ul>

      {/* Toplu işlem çubuğu */}
      {selected.size > 0 && (
        <div role="region" aria-label="Toplu işlemler" className="bulk-bar fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-2xl bg-surface-inverse p-2.5 pl-4 text-white shadow-[var(--shadow-3)] sm:inset-x-6 lg:left-[calc(var(--pn-shell-w,17rem)+1.5rem)]">
          <span className="mr-auto text-sm font-semibold">{selected.size} ilan seçildi</span>
          {bulkActions.map((action) => {
            const Icon = { publish: Rocket, archive: Archive, feature: Star, unfeature: StarOff, delete: Trash2, restore: ArchiveRestore, purge: Trash2 }[action];
            return (
              <Button
                key={action}
                size="sm"
                variant={action === 'delete' || action === 'purge' ? 'danger' : 'inverse'}
                onClick={() => request([...selected], action)}
                disabled={pending}
              >
                <Icon /> <span className="hidden sm:inline">{ACTION_LABELS[action].verb}</span>
              </Button>
            );
          })}
          <Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setSelected(new Set())} aria-label="Seçimi temizle">
            <X />
          </Button>
        </div>
      )}

      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirm(null)}
          title={CONFIRM[confirm.action]?.title ?? ''}
          description={CONFIRM[confirm.action]?.description}
          destructive={CONFIRM[confirm.action]?.destructive}
          confirmLabel={ACTION_LABELS[confirm.action].verb}
          onConfirm={() => run(confirm.ids, confirm.action)}
        >
          {confirm.ids.length <= 5 && (
            <ul className="mt-4 space-y-1 text-[13px] text-muted-foreground">
              {confirm.ids.map((id) => (
                <li key={id} className="truncate">
                  • {titles.get(id)}
                </li>
              ))}
            </ul>
          )}
        </ConfirmDialog>
      )}

      {missingConfirm && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setMissingConfirm(null)}
          title="Boş kalan bilgiler"
          description={`${missingConfirm.items.length} ilanda boş kalan bilgi var; ilanda satırları çıkmaz. Bu bir hatırlatmadır, bu hâliyle devam edebilirsiniz. Henüz hiçbir ilana işlem yapılmadı.`}
          confirmLabel={missingConfirm.action === 'restore' ? 'Yine de geri yükle' : 'Yine de yayınla'}
          onConfirm={() => run(missingConfirm.ids, missingConfirm.action, true)}
        >
          <ul className="mt-4 max-h-60 space-y-2 overflow-y-auto text-[13px]">
            {missingConfirm.items.map((x) => (
              <li key={x.id} className="rounded-xl bg-warning-soft px-3 py-2 text-warning">
                <span className="line-clamp-1 font-semibold">{x.label}</span>
                {missingInfoText(x.missing)}
              </li>
            ))}
          </ul>
        </ConfirmDialog>
      )}

      {failures && (
        <Dialog open onOpenChange={(open) => !open && setFailures(null)}>
          <DialogContent
            title={`${failures.result.failed.length} ilan için işlem yapılamadı`}
            description={`"${ACTION_LABELS[failures.action].verb}" işlemi aşağıdaki ilanlara uygulanamadı:`}
          >
            <ul className="mt-4 max-h-80 space-y-3 overflow-y-auto">
              {failures.result.failed.map((f) => (
                <li key={f.id} className="rounded-xl bg-surface-muted p-3 text-sm">
                  <p className="font-semibold">{titles.get(f.id) ?? f.id}</p>
                  <p className="mt-0.5 text-muted-foreground">{f.error}</p>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <Button onClick={() => setFailures(null)}>Tamam</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
