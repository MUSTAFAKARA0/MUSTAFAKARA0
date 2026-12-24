import type { Metadata } from 'next';
import { getT, useT } from '#i18n';
import { notFound } from 'next/navigation';
import { ArrowRight, BookOpenText } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { Pagination } from '@/components/common/pagination';
import { MediaImage } from '@/components/common/media-image';
import Link from '@/components/common/site-link';
import { OfisMetni } from '@/components/content/ofis-metni';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { BLOG } from '@/i18n/tr/site/blog';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { MENU } from '@/i18n/tr/site/menu';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { pageCanonical, pageShare } from '@/modules/seo/og';
import { getPostsPage, listeCevrildi, type PostSummary } from '@/modules/content/queries';
import { pageRobots } from '@/modules/seo/site-metadata';
import { getSiteView, requireSiteTenant, siteIsNoindex } from '@/site-config/load';
import { applyPageSeo, guardSitePage, sitePageSettings } from '@/site-config/pages';

export const revalidate = 300;

function pageFrom(searchParams: Record<string, string | string[] | undefined>): number {
  return Math.max(1, parsePositiveInt(firstParam(searchParams.sayfa), 10_000) ?? 1);
}

export async function generateMetadata({ params, searchParams }: PageProps<'/t/[tenant]/blog'>): Promise<Metadata> {
  const tenant = await requireSiteTenant((await params).tenant, '/blog');
  const page = pageFrom(await searchParams);
  const t = getT(BLOG);
  const title = page > 1 ? t('baslikSayfa', { sayfa: page }) : t('baslik');
  const description = t('metaAciklama', { ofis: tenant.settings.display_name });
  const canonical = page > 1 ? `/blog?sayfa=${page}` : '/blog';
  // Türkçe kalan yazı varsa İngilizce liste dizine eklenmez; ofisin Türkçe arama motoru metni İngilizcede hiç kullanılmaz
  const en = tenant.locale === 'en';
  const ceviriVar = await listeCevrildi(tenant, 'yazi');
  return applyPageSeo(page > 1 || en ? undefined : await sitePageSettings(tenant, 'blog'), {
    title,
    description,
    ...pageCanonical(tenant, canonical, { ceviriVar }),
    ...pageShare(tenant, { title, description, path: canonical }, (await getSiteView(tenant)).preview),
    ...(en && !ceviriVar ? pageRobots(await siteIsNoindex(tenant), { index: false, follow: true }) : {}),
  });
}

function PostCard({ post, featured = false }: { post: PostSummary; featured?: boolean }) {
  const t = useT(BLOG);
  const { formatDate } = useFormat();
  return (
    <Link href={`/blog/${post.slug}`} className={featured ? 'group grid gap-6 md:grid-cols-[1.25fr_1fr] md:items-center md:gap-10' : 'group block'}>
      <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-surface-muted">
        {post.cover ? (
          <MediaImage
            media={post.cover}
            alt=""
            fill
            sizes={featured ? '(min-width: 1312px) 700px, (min-width: 768px) 55vw, 100vw' : '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw'}
            preload={featured}
            className="object-cover transition duration-700 ease-premium group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground/60">
            <BookOpenText className="size-10" aria-hidden />
          </div>
        )}
      </div>
      <div className={featured ? 'md:py-4' : undefined}>
        <p className={featured ? 'text-sm text-muted-foreground' : 'mt-4 text-[13px] text-muted-foreground'}>
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
        </p>
        {featured ? (
          <h2 className="mt-2 font-display text-display-lg text-foreground group-hover:underline"><OfisMetni ceviri={post.ceviri}>{post.title}</OfisMetni></h2>
        ) : (
          <h2 className="mt-1.5 text-[17.5px] leading-snug font-bold text-foreground group-hover:underline"><OfisMetni ceviri={post.ceviri}>{post.title}</OfisMetni></h2>
        )}
        {post.excerpt && (
          <p className={featured ? 'mt-4 text-[16.5px] leading-relaxed text-muted-foreground' : 'mt-2 line-clamp-3 text-[14.5px] leading-relaxed text-muted-foreground'}>
            <OfisMetni ceviri={post.ceviri}>{post.excerpt}</OfisMetni>
          </p>
        )}
        {featured && (
          <span className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-foreground">
            {t('yaziyiOkuyun')} <ArrowRight className="size-4 transition group-hover:translate-x-1" aria-hidden />
          </span>
        )}
      </div>
    </Link>
  );
}

export default async function BlogIndexPage({ params, searchParams }: PageProps<'/t/[tenant]/blog'>) {
  const tenant = await requireSiteTenant((await params).tenant, '/blog');
  await guardSitePage(tenant, 'blog');
  const t = getT(BLOG);
  const rehber = getT(MENU)('rehber');
  const page = pageFrom(await searchParams);
  const { items, pageCount } = await getPostsPage(tenant.id, page);
  if (page > 1 && items.length === 0) notFound();
  const [first, ...rest] = items;
  const featured = page === 1 ? first : undefined;
  const grid = page === 1 ? rest : items;

  return (
    <>
      <PageHeader
        tenant={tenant}
        eyebrow={rehber}
        title={t('baslik')}
        description={t('aciklama')}
        crumbs={[{ name: rehber, path: '/blog' }]}
      />
      <div className="container-page py-12 sm:py-16">
        {items.length === 0 ? (
          <EmptyState
            icon={BookOpenText}
            title={t('bosBaslik')}
            description={t('bosAciklama')}
            action={
              <Button asChild>
                <Link href="/ilanlar">{getT(CERCEVE)('ilanlaraGit')}</Link>
              </Button>
            }
          />
        ) : (
          <>
            {featured && (
              <div className="border-b border-border pb-12 sm:pb-16">
                <PostCard post={featured} featured />
              </div>
            )}
            {grid.length > 0 && (
              <ul className={`su-enter grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 ${featured ? 'mt-12 sm:mt-16' : ''}`}>
                {grid.map((post) => (
                  <li key={post.id}>
                    <PostCard post={post} />
                  </li>
                ))}
              </ul>
            )}
            <Pagination page={page} pageCount={pageCount} hrefFor={(n) => (n > 1 ? `/blog?sayfa=${n}` : '/blog')} />
          </>
        )}
      </div>
    </>
  );
}
