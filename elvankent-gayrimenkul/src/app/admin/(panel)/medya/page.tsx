import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { AlertTriangle, HardDrive, ImageIcon, Images, Loader2, Star, Trash2 } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { AdminPageHeader, EmptyPanel, StatCard } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { MediaImage } from '@/components/common/media-image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { Progress } from '@/components/ui/progress';
import { deleteMedia } from '@/app/actions/media';
import { getFormat } from '@/hooks/use-format';
import { MEDYA } from '@/i18n/tr/panel/medya';
import { firstParam, isUuid, parsePositiveInt } from '@/lib/utils';
import {
  LIBRARY_SIZES,
  LIBRARY_TYPES,
  libraryPropertyOptions,
  libraryUsage,
  listLibrary,
  type LibraryFilters,
  type LibrarySize,
  type LibraryType,
} from '@/modules/media/library';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(MEDYA, 'baslik');

const DAYS = [7, 30, 90, 365];

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined;
}

export default async function MediaLibraryPage({ searchParams }: PageProps<'/admin/medya'>) {
  const ctx = await requirePagePermission('media.manage');
  const t = getT(MEDYA);
  const { formatBytes, formatDate, formatNumber, formatShortDate } = getFormat();
  const sp = await searchParams;
  const filters: LibraryFilters = {
    kind: pick(firstParam(sp.tur), ['ilan', 'icerik'] as const),
    propertyId: isUuid(firstParam(sp.ilan)) ? firstParam(sp.ilan) : undefined,
    type: pick(firstParam(sp.tip), Object.keys(LIBRARY_TYPES) as LibraryType[]),
    size: pick(firstParam(sp.boyut), Object.keys(LIBRARY_SIZES) as LibrarySize[]),
    days: DAYS.includes(Number(firstParam(sp.tarih))) ? Number(firstParam(sp.tarih)) : undefined,
    status: pick(firstParam(sp.durum), ['ready', 'failed', 'pending'] as const),
    q: firstParam(sp.q),
    sort: pick(firstParam(sp.sirala), ['yeni', 'eski', 'buyuk'] as const) ?? 'yeni',
    page: Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1),
  };
  const [{ items, total, pageCount }, usage, properties] = await Promise.all([listLibrary(ctx, filters), libraryUsage(ctx), libraryPropertyOptions(ctx)]);
  const filtered = Object.entries(filters).some(([k, v]) => !['sort', 'page'].includes(k) && v !== undefined && v !== '');
  const limitBytes = usage.limitMb ? usage.limitMb * 1024 * 1024 : null;

  const hrefFor = (page: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = firstParam(v);
      if (value && k !== 'sayfa') params.set(k, value);
    }
    if (page > 1) params.set('sayfa', String(page));
    const qs = params.toString();
    return qs ? `/admin/medya?${qs}` : '/admin/medya';
  };

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t('toplam')} value={formatNumber(total)} icon={Images} hint={filtered ? t('suzgeceUyan') : t('tumGorseller')} />
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[13px] font-semibold text-muted-foreground">{t('depolama')}</p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-foreground/70">
              <HardDrive className="size-[18px]" aria-hidden />
            </span>
          </div>
          <p className="numeric mt-2 text-[1.75rem] leading-none font-bold tracking-tight">{formatBytes(usage.usedBytes)}</p>
          {limitBytes ? (
            <>
              <Progress
                value={(usage.usedBytes / limitBytes) * 100}
                label={t('depolamaOrani')}
                tone={usage.usedBytes / limitBytes > 0.9 ? 'danger' : 'primary'}
                className="mt-3"
              />
              <p className="mt-2 text-[12.5px] text-muted-foreground">{t('planSiniri', { sinir: formatBytes(limitBytes) })}</p>
            </>
          ) : (
            <p className="mt-2 text-[12.5px] text-muted-foreground">{t('orijinaller')}</p>
          )}
        </div>
        <StatCard
          label={t('sorunlu')}
          value={formatNumber(usage.failed + usage.pending)}
          icon={AlertTriangle}
          tone={usage.failed ? 'warning' : 'default'}
          hint={t('sorunluSayi', { basarisiz: formatNumber(usage.failed), bekleyen: formatNumber(usage.pending) })}
          href={usage.failed ? '/admin/medya?durum=failed' : undefined}
        />
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        <form action="/admin/medya" className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4 2xl:grid-cols-8" aria-label={t('suzgecler')}>
          <div className="sm:col-span-2 lg:col-span-4 2xl:col-span-2">
            <label htmlFor="m-q" className="sr-only">
              {t('dosyaAra')}
            </label>
            <Input id="m-q" name="q" defaultValue={filters.q} placeholder={t('dosyaAra')} className="h-10" />
          </div>
          <FilterSelect id="m-ilan" name="ilan" label={t('ilan')} value={filters.propertyId} options={properties.map((p) => ({ value: p.id, label: p.label }))} all={t('tumIlanlar')} />
          <FilterSelect
            id="m-tur"
            name="tur"
            label={t('kullanim')}
            value={filters.kind}
            options={[
              { value: 'ilan', label: t('ilanFotograflari') },
              { value: 'icerik', label: t('icerikGorselleri') },
            ]}
            all={t('butunGorseller')}
          />
          <FilterSelect id="m-tip" name="tip" label={t('dosyaTipi')} value={filters.type} options={Object.entries(LIBRARY_TYPES).map(([value, x]) => ({ value, label: x.label }))} all={t('tumTipler')} />
          <FilterSelect id="m-boyut" name="boyut" label={t('boyut')} value={filters.size} options={Object.entries(LIBRARY_SIZES).map(([value, s]) => ({ value, label: t(s.baslik) }))} all={t('tumBoyutlar')} />
          <FilterSelect id="m-tarih" name="tarih" label={t('tarih')} value={filters.days ? String(filters.days) : undefined} options={DAYS.map((d) => ({ value: String(d), label: d === 365 ? t('sonBirYil') : t('sonGun', { n: d }) }))} all={t('tumZamanlar')} />
          <FilterSelect
            id="m-sirala"
            name="sirala"
            label={t('siralama')}
            value={filters.sort === 'yeni' ? undefined : filters.sort}
            options={[
              { value: 'eski', label: t('enEski') },
              { value: 'buyuk', label: t('enBuyuk') },
            ]}
            all={t('enYeni')}
          />
          {filters.status && <input type="hidden" name="durum" value={filters.status} />}
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4 2xl:col-span-8 2xl:justify-end">
            <Button type="submit" size="sm">
              {t('filtrele')}
            </Button>
            {filtered && (
              <Button asChild size="sm" variant="ghost">
                <Link href="/admin/medya">{t('temizle')}</Link>
              </Button>
            )}
          </div>
        </form>

        {items.length === 0 ? (
          <EmptyPanel
            icon={ImageIcon}
            title={filtered ? t('bosSuzgec') : t('bos')}
            description={filtered ? t('bosSuzgecAciklama') : t('bosAciklama')}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-4 p-4 min-[480px]:grid-cols-2 sm:p-5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {items.map((m) => (
              <li key={m.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
                <div className="relative aspect-[4/3] bg-surface-muted">
                  {m.status === 'ready' ? (
                    <MediaImage media={m.media} alt={m.media.alt_text ?? ''} fill sizes="(min-width: 1536px) 18vw, (min-width: 1024px) 25vw, (min-width: 480px) 45vw, 90vw" className="object-cover" />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-[12.5px] text-muted-foreground">
                      {m.status === 'failed' ? <AlertTriangle className="size-6 text-warning" aria-hidden /> : <Loader2 className="size-6" aria-hidden />}
                      <span>{m.status === 'failed' ? (m.error ?? t('islemeBasarisiz')) : t('yuklemeTamamlanmadi')}</span>
                    </div>
                  )}
                  <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                    {m.status === 'failed' && <Badge variant="danger">{t('basarisiz')}</Badge>}
                    {m.status === 'pending' && <Badge variant="warning">{t('bekliyor')}</Badge>}
                    {m.isCover && (
                      <Badge variant="glass">
                        <Star aria-hidden /> {t('kapak')}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex min-w-0 flex-1 flex-col p-3.5">
                  <p className="truncate text-[13.5px] font-semibold" title={m.fileName ?? undefined}>
                    {m.fileName ?? t('adsizDosya')}
                  </p>
                  <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[12.5px]">
                    <dt className="text-muted-foreground">{t('cozunurluk')}</dt>
                    <dd className="numeric truncate text-right">{m.width && m.height ? `${m.width}×${m.height}` : '—'}</dd>
                    <dt className="text-muted-foreground">{t('boyut')}</dt>
                    <dd className="numeric truncate text-right" title={m.variantsByteSize ? t('uretilenBoyutlar', { boyut: formatBytes(m.variantsByteSize) }) : undefined}>
                      {m.byteSize ? formatBytes(m.byteSize) : '—'}
                      {m.mimeType && <span className="text-muted-foreground"> · {m.mimeType.replace('image/', '').toUpperCase()}</span>}
                    </dd>
                    <dt className="text-muted-foreground">{t('yuklendi')}</dt>
                    <dd className="truncate text-right">{t.locale === 'tr' ? formatDate(m.createdAt) : formatShortDate(m.createdAt)}</dd>
                  </dl>
                  <p className="mt-2 truncate text-[12.5px]">
                    {m.property ? (
                      <Link href={`/admin/ilanlar/${m.property.id}?adim=fotograflar`} className="font-medium text-primary-ink hover:underline" title={m.property.title}>
                        {m.property.referenceNo} · {m.property.title}
                      </Link>
                    ) : m.usedBy.length ? (
                      <Link href={`/admin/icerikler/${m.usedBy[0].id}`} className="font-medium text-primary-ink hover:underline" title={m.usedBy[0].title}>
                        {t('blogKapagi', { baslik: m.usedBy[0].title })}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">{t('kullanilmiyor')}</span>
                    )}
                    {m.property?.deleted && <span className="text-warning"> {t('copte')}</span>}
                  </p>
                  <div className="mt-auto flex justify-end pt-3">
                    <ActionButton
                      size="xs"
                      variant="danger-ghost"
                      confirm={{
                        title: t('silSoru'),
                        description: m.property
                          ? t('silIlan')
                          : m.usedBy.length
                            ? t('silKapak')
                            : t('silDosya'),
                        confirmLabel: t('sil'),
                        destructive: true,
                      }}
                      action={async () => {
                        'use server';
                        return deleteMedia(m.id);
                      }}
                    >
                      <Trash2 /> {t('sil')}
                    </ActionButton>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pagination page={filters.page} pageCount={pageCount} hrefFor={hrefFor} />
    </>
  );
}

function FilterSelect({ id, name, label, value, options, all }: { id: string; name: string; label: string; value?: string; options: { value: string; label: string }[]; all: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Select id={id} name={name} defaultValue={value ?? ''} className="h-10 truncate">
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
