import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { FileText, ImageIcon, Newspaper, PencilLine, Plus, RotateCcw, Scale, Search, Trash2 } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { SiteLinkButton } from '@/components/panel/site-link-button';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { MediaImage } from '@/components/common/media-image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form-controls';
import { purgePost, setPostDeleted } from '@/app/actions/admin-content';
import { getFormat } from '@/hooks/use-format';
import { ICERIKLER } from '@/i18n/tr/panel/icerikler';
import { cn, firstParam, isFutureDate, parsePositiveInt } from '@/lib/utils';
import { listAdminPages, listAdminPosts, postCounts, type PostFilter } from '@/modules/content/admin-queries';
import { officeSiteHref } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ICERIKLER, 'baslik');

const FILTERS = [
  { value: 'all', baslik: 'durum.tumu' },
  { value: 'published', baslik: 'durum.yayinda' },
  { value: 'scheduled', baslik: 'durum.zamanlanmis' },
  { value: 'draft', baslik: 'durum.taslak' },
  { value: 'cop', baslik: 'durum.cop' },
] as const satisfies readonly { value: PostFilter; baslik: string }[];

const tabClass = (active: boolean) =>
  cn(
    'inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition',
    active ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
  );

export default async function ContentPage({ searchParams }: PageProps<'/admin/icerikler'>) {
  const ctx = await requirePagePermission('content.manage');
  const t = getT(ICERIKLER);
  const sp = await searchParams;
  const tab = firstParam(sp.sekme) === 'sayfalar' ? 'pages' : 'posts';
  const tenant = await getTenant(ctx.org.slug);
  // Ofisin KENDİ adresi (siteAddress); yoksa null: başka ofisin (varsayılan sitenin) adresi yazılmaz
  const siteLink = (path: string) => officeSiteHref(tenant?.siteAddress, path);

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
        actions={
          tab === 'posts' && (
            <Button asChild>
              <Link href="/admin/icerikler/yeni">
                <Plus /> {t('yeniYazi')}
              </Link>
            </Button>
          )
        }
      />
      <nav aria-label={t('icerikTuru')} className="tab-strip scrollbar-none relative -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <Link href="/admin/icerikler" aria-current={tab === 'posts' ? 'page' : undefined} className={tabClass(tab === 'posts')}>
          <Newspaper className="size-4" aria-hidden /> {t('sekme.yazilar')}
        </Link>
        <Link href="/admin/icerikler?sekme=sayfalar" aria-current={tab === 'pages' ? 'page' : undefined} className={tabClass(tab === 'pages')}>
          <FileText className="size-4" aria-hidden /> {t('sekme.sayfalar')}
        </Link>
      </nav>
      {tab === 'posts' ? <PostsTab sp={sp} siteLink={siteLink} ctx={ctx} /> : <PagesTab ctx={ctx} siteLink={siteLink} />}
    </>
  );
}

type Ctx = Awaited<ReturnType<typeof requirePagePermission>>;

async function PostsTab({ sp, siteLink, ctx }: { sp: Record<string, string | string[] | undefined>; siteLink: (path: string) => string | null; ctx: Ctx }) {
  const t = getT(ICERIKLER);
  const { formatDate, formatRelativeDate } = getFormat();
  const filter = (FILTERS.some((f) => f.value === firstParam(sp.durum)) ? firstParam(sp.durum) : 'all') as PostFilter;
  const q = firstParam(sp.q);
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  const [{ rows, pageCount, total }, counts] = await Promise.all([listAdminPosts(ctx, filter, q, page), postCounts(ctx)]);
  const trash = filter === 'cop';

  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    if (filter !== 'all') params.set('durum', filter);
    if (q) params.set('q', q);
    if (p > 1) params.set('sayfa', String(p));
    const qs = params.toString();
    return qs ? `/admin/icerikler?${qs}` : '/admin/icerikler';
  };

  return (
    <>
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label={t('yaziDurumu')} className="scrollbar-none relative -mx-1 flex gap-1 overflow-x-auto px-1">
            {FILTERS.map((f) => {
              const active = f.value === filter;
              return (
                <Link
                  key={f.value}
                  href={f.value === 'all' ? '/admin/icerikler' : `/admin/icerikler?durum=${f.value}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition', active ? 'bg-surface-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}
                >
                  {f.value === 'cop' && <Trash2 className="size-3.5" aria-hidden />}
                  {t(f.baslik)}
                  <span className="numeric text-[11.5px] text-muted-foreground">{counts[f.value]}</span>
                </Link>
              );
            })}
          </nav>
          <form action="/admin/icerikler" role="search" className="relative w-full lg:w-72">
            {filter !== 'all' && <input type="hidden" name="durum" value={filter} />}
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="post-search" className="sr-only">
              {t('yaziAra')}
            </label>
            <Input id="post-search" name="q" defaultValue={q} placeholder={t('baslikAra')} className="h-10 pl-10" />
          </form>
        </div>
        {trash && rows.length > 0 && (
          <p className="border-b border-border bg-warning-soft px-5 py-2.5 text-[13px] text-warning">{t('copNotu')}</p>
        )}
        {rows.length === 0 ? (
          <EmptyPanel
            icon={trash ? Trash2 : Newspaper}
            title={trash ? t('bos.cop') : total === 0 && filter === 'all' && !q ? t('bos.yazi') : t('bos.suzgec')}
            description={trash ? undefined : t('bosAciklama')}
            action={
              !trash && (
                <Button asChild>
                  <Link href="/admin/icerikler/yeni">
                    <Plus /> {t('yeniYazi')}
                  </Link>
                </Button>
              )
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((p) => {
              const scheduled = p.status === 'published' && isFutureDate(p.publishedAt);
              return (
                <li key={p.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="relative hidden h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-surface-muted sm:block">
                      {p.cover ? (
                        <MediaImage media={p.cover} alt="" fill sizes="96px" className="object-cover" />
                      ) : (
                        <ImageIcon className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-muted-foreground/60" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        {trash ? (
                          <span className="text-[15px] font-semibold">{p.title}</span>
                        ) : (
                          <Link href={`/admin/icerikler/${p.id}`} className="text-[15px] font-semibold hover:underline">
                            {p.title}
                          </Link>
                        )}
                        {trash ? (
                          <Badge variant="danger">{t('copte')}</Badge>
                        ) : p.status === 'draft' ? (
                          <Badge>{t('durum.taslak')}</Badge>
                        ) : scheduled ? (
                          <Badge variant="info">{t('zamanlandi')}</Badge>
                        ) : (
                          <Badge variant="success">{t('durum.yayinda')}</Badge>
                        )}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                        {t('yaziSatiri', { adres: p.slug, tarih: p.status === 'published' && p.publishedAt ? t(scheduled ? 'yayinaGirecek' : 'yayinTarihi', { tarih: formatDate(p.publishedAt) }) : t('guncellendi', { zaman: formatRelativeDate(p.updatedAt) }) })}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 sm:justify-end">
                    {trash ? (
                      <>
                        <ActionButton
                          size="xs"
                          action={async () => {
                            'use server';
                            return setPostDeleted(p.id, false);
                          }}
                        >
                          <RotateCcw /> {t('geriYukle')}
                        </ActionButton>
                        <ActionButton
                          size="xs"
                          variant="danger-ghost"
                          confirm={{ title: t('kaliciSilSoru'), description: t('kaliciSilAciklama'), confirmLabel: t('kaliciSil'), destructive: true }}
                          action={async () => {
                            'use server';
                            return purgePost(p.id);
                          }}
                        >
                          <Trash2 /> {t('kaliciSil')}
                        </ActionButton>
                      </>
                    ) : (
                      <>
                        <Button asChild size="xs" variant="outline">
                          <Link href={`/admin/icerikler/${p.id}`}>
                            <PencilLine /> {t('duzenle')}
                          </Link>
                        </Button>
                        {p.status === 'published' && !scheduled && (
                          <SiteLinkButton size="xs" variant="ghost" href={siteLink(`/blog/${p.slug}`)}>
                            {t('goruntule')}
                          </SiteLinkButton>
                        )}
                        <ActionButton
                          size="xs"
                          variant="danger-ghost"
                          confirm={{ title: t('copeSoru'), description: t('copeAciklama'), confirmLabel: t('tasi') }}
                          action={async () => {
                            'use server';
                            return setPostDeleted(p.id, true);
                          }}
                        >
                          <Trash2 /> {t('sil')}
                        </ActionButton>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Pagination page={page} pageCount={pageCount} hrefFor={hrefFor} />
    </>
  );
}

async function PagesTab({ ctx, siteLink }: { ctx: Ctx; siteLink: (path: string) => string | null }) {
  const t = getT(ICERIKLER);
  const { formatRelativeDate } = getFormat();
  const pages = await listAdminPages(ctx);
  const pendingLegal = pages.filter((p) => p.legal && !p.legalReviewed).length;
  return (
    <>
      {pendingLegal > 0 && (
        <div className="mb-5 flex gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-[13.5px] text-warning">
          <Scale className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">{t('hukukiBekliyor', { n: pendingLegal })}</span>{' '}
            <span className="text-foreground/80">{t('hukukiAciklama')}</span>
          </p>
        </div>
      )}
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        <ul className="divide-y divide-border">
          {pages.map((p) => (
            <li key={p.key} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/icerikler/sayfa/${p.key}`} className="text-[15px] font-semibold hover:underline">
                    {p.saved ? p.title : t(`sayfaAdi.${p.key}`)}
                  </Link>
                  {p.saved ? <Badge variant="success">{t('ozellestirildi')}</Badge> : <Badge>{t('varsayilanSablon')}</Badge>}
                  {p.legal && (p.legalReviewed ? <Badge variant="info">{t('incelendi')}</Badge> : <Badge variant="warning">{t('incelemeBekliyor')}</Badge>)}
                </p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {p.path}
                  {p.updatedAt && t('guncellendiEk', { zaman: formatRelativeDate(p.updatedAt) })}
                </p>
              </div>
              <div className="flex gap-1.5">
                <Button asChild size="xs" variant="outline">
                  <Link href={`/admin/icerikler/sayfa/${p.key}`}>
                    <PencilLine /> {t('duzenle')}
                  </Link>
                </Button>
                <SiteLinkButton size="xs" variant="ghost" href={siteLink(p.path)}>
                  {t('goruntule')}
                </SiteLinkButton>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
