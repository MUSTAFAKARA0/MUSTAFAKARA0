import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { SeoForm } from '@/components/site-editor/structure-forms';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const metadata: Metadata = { title: 'SEO görünürlüğü · Site yönetimi' };

/** Sitenin genel SEO ayarları (taslak). Yönlendirmeler ve sayfa bazlı SEO kayıtları /admin/seo'dadır. */
export default async function Page() {
  const { ctx, site } = await getOfficeSite();
  return (
    <>
      <p className="mb-5 text-[13px] text-muted-foreground">
        Sitenin arama motorlarına açık olup olmadığı ve genel başlığı.
        {ctx.can('seo.manage') && (
          <>
            {' '}
            Yönlendirmeler, paylaşım görseli ve Google doğrulaması{' '}
            <Link href="/admin/seo" className="font-semibold text-primary hover:underline">
              SEO ve yönlendirmeler
            </Link>{' '}
            sayfasındadır.
          </>
        )}
      </p>
      <SeoForm initial={site.draft.seo} fallback={{ title: site.brand.display_name, description: site.brand.description ?? '' }} />
    </>
  );
}
