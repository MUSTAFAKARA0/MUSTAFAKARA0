import type { Metadata } from 'next';
import { getT } from '#i18n';
import { CheckCircle2 } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { LeadForm } from '@/components/forms/lead-form';
import { DEGERLEME_SAYFASI } from '@/i18n/tr/site/degerleme-sayfasi';
import { MENU } from '@/i18n/tr/site/menu';
import { pageCanonical, pageShare } from '@/modules/seo/og';
import { getSiteView, requireSiteTenant } from '@/site-config/load';
import { applyPageSeo, guardSitePage, sitePageSettings } from '@/site-config/pages';

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/degerleme'>): Promise<Metadata> {
  const tenant = await requireSiteTenant((await params).tenant, '/degerleme');
  const t = getT(DEGERLEME_SAYFASI);
  const title = t('metaBaslik');
  const description = t('metaAciklama');
  // Ofisin arama motoru metni Türkçedir; İngilizce sayfada varsayılan İngilizce kalır
  return applyPageSeo(tenant.locale === 'en' ? undefined : await sitePageSettings(tenant, 'degerleme'), {
    title,
    description,
    ...pageCanonical(tenant, '/degerleme'),
    ...pageShare(tenant, { title, description, path: '/degerleme' }, (await getSiteView(tenant)).preview),
  });
}

const POINTS = ['adim.1', 'adim.2', 'adim.3'] as const;

/**
 * Değerleme talebi (lead formu). Sistem otomatik "tahmini değer" ÜRETMEZ:
 * gerçek bir veri modeli olmadan rakam vermek yanıltıcı olur.
 */
export default async function ValuationPage({ params }: PageProps<'/t/[tenant]/degerleme'>) {
  const tenant = await requireSiteTenant((await params).tenant, '/degerleme');
  await guardSitePage(tenant, 'degerleme');
  const t = getT(DEGERLEME_SAYFASI);
  return (
    <>
      <PageHeader
        tenant={tenant}
        eyebrow={t('mulkSahipleri')}
        title={t('baslik')}
        description={t('aciklama')}
        crumbs={[{ name: getT(MENU)('degerleme'), path: '/degerleme' }]}
      />
      <div className="container-page grid grid-cols-1 gap-12 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-16">
        <div>
          <h2 className="font-display text-2xl">{t('nasilIsler')}</h2>
          <ol className="mt-6 space-y-5">
            {POINTS.map((p, i) => (
              <li key={p} className="flex gap-4">
                <span className="numeric flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft font-bold text-primary-ink">
                  {i + 1}
                </span>
                <p className="pt-1.5 text-[15.5px] leading-relaxed text-foreground/85">{t(p)}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 flex gap-2.5 rounded-2xl bg-surface-muted p-4 text-sm leading-relaxed text-muted-foreground">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {t('resmiRapor')}
          </p>
        </div>
        <div className="rounded-[1.5rem] border border-border bg-surface p-6 shadow-sm sm:p-8">
          <LeadForm kind="valuation" />
        </div>
      </div>
    </>
  );
}
