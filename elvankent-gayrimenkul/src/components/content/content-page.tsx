import type { Metadata } from 'next';
import { pageCanonical } from '@/modules/seo/og';
import { Scale } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import Link from '@/components/common/site-link';
import { OfisGovdesi } from '@/components/content/ofis-metni';
import { getT } from '#i18n';
import { formatlar } from '@/lib/format';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { ICERIK } from '@/i18n/tr/site/icerik';
import { getContentPage } from '@/modules/content/queries';
import { Markdown, MarkdownFragment, markdownToPlainText } from '@/modules/content/markdown';
import { PAGE_DEFINITIONS, type PageKey } from '@/modules/content/default-pages';
import { pageRobots } from '@/modules/seo/site-metadata';
import { requireSiteTenant, siteIsNoindex } from '@/site-config/load';
import { applyPageSeo, guardSitePage, sitePageSettings } from '@/site-config/pages';
import type { PageKey as SitePageKey } from '@/site-config/schema';

/** KARAY › Sayfalar ile yönetilen içerik sayfaları (yasal metinler her zaman yayındadır) */
const MANAGED: Partial<Record<PageKey, SitePageKey>> = { about: 'hakkimizda', services: 'hizmetlerimiz' };

const yasalAnahtar = (key: PageKey) => (key === 'about' || key === 'services' ? null : key);

export async function contentPageMetadata(tenantKey: string, key: PageKey): Promise<Metadata> {
  const tenant = await requireSiteTenant(tenantKey, PAGE_DEFINITIONS[key].path);
  const page = await getContentPage(tenant, key);
  const managed = MANAGED[key];
  const yasal = yasalAnahtar(key);
  if (tenant.locale === 'en' && yasal) {
    const t = getT(ICERIK);
    return { title: t(`yasal.${yasal}`), description: t('resmiMetin'), ...pageCanonical(tenant, page.path), ...pageRobots(await siteIsNoindex(tenant), { index: false, follow: true }) };
  }
  // Ofisin arama motoru metni Türkçedir: İngilizce şablonlu sayfada kullanılmaz. Metni Türkçe kalan İngilizce sayfa dizine eklenmez.
  const ingilizce = tenant.locale === 'en' && page.isTemplate;
  const settings = managed && !ingilizce ? await sitePageSettings(tenant, managed) : undefined;
  return {
    ...applyPageSeo(settings, {
      title: page.seoTitle ?? settings?.title ?? page.title,
      description: page.seoDescription ?? (markdownToPlainText(page.body, 160) || page.description),
      ...pageCanonical(tenant, page.path, { ceviriVar: page.ceviriVar }),
    }),
    ...(tenant.locale === 'en' && !page.isTemplate && !page.ceviri ? pageRobots(await siteIsNoindex(tenant), { index: false, follow: true }) : {}),
  };
}

/** Yönetim panelinden düzenlenebilen sayfalar (Hakkımızda, KVKK, gizlilik...) */
export async function ContentPageView({ tenantKey, pageKey, children }: { tenantKey: string; pageKey: PageKey; children?: React.ReactNode }) {
  const tenant = await requireSiteTenant(tenantKey, PAGE_DEFINITIONS[pageKey].path);
  const managed = MANAGED[pageKey];
  const settings = managed ? await guardSitePage(tenant, managed) : undefined;
  const page = await getContentPage(tenant, pageKey);
  const t = getT(ICERIK);
  const yasal = tenant.locale === 'en' ? yasalAnahtar(pageKey) : null;
  const title = yasal ? t(`yasal.${yasal}`) : (settings?.title ?? page.title);
  const { formatDate } = formatlar(getT(BICIM));
  const govde = <Markdown source={page.body} className="prose-content" />;
  return (
    <>
      <PageHeader tenant={tenant} title={title} crumbs={[{ name: title, path: page.path }]} />
      <div className="container-page py-12 sm:py-16">
        <div className="mx-auto max-w-3xl">
          {page.needsLegalReview && (
            <div role="note" className="mb-8 flex gap-3 rounded-2xl bg-warning-soft p-4 text-sm leading-relaxed text-warning">
              <Scale className="mt-0.5 size-5 shrink-0" aria-hidden />
              <p>
                <MarkdownFragment text={t('taslakUyarisi')} />
              </p>
            </div>
          )}
          {yasal ? (
            // Resmî metin çevrilmez: kısa not + Türkçe metin ve Türkçe sayfanın bağlantısı
            <>
              <p role="note" className="mb-8 rounded-2xl bg-surface-muted p-4 text-sm leading-relaxed">
                {t('resmiMetin')}{' '}
                <Link href={page.path} hrefLang="tr" className="font-semibold underline underline-offset-2">
                  {t('turkceSayfa')}
                </Link>
              </p>
              <div lang="tr">{govde}</div>
            </>
          ) : page.isTemplate ? (
            govde
          ) : (
            <OfisGovdesi ceviri={page.ceviri}>{govde}</OfisGovdesi>
          )}
          {page.updatedAt && <p className="mt-10 text-sm text-muted-foreground">{t('sonGuncelleme', { tarih: formatDate(page.updatedAt) })}</p>}
          {children}
        </div>
      </div>
    </>
  );
}
