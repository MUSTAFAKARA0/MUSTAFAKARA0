import type { Metadata } from 'next';
import { Eye, Info } from 'lucide-react';
import Link from '@/components/common/intent-link';
import { ThemeForm } from '@/components/site-editor/appearance-forms';
import { DesignFamilyPicker } from '@/components/site-editor/design-family-picker';
import { Button } from '@/components/ui/button';
import { selectableFamilies } from '@/modules/platform/design-access';
import { familyOptions } from '@/site-editor/families';
import { getOfficeSite, previewBrand } from '@/app/admin/(panel)/site/site-data';
import { getOrgSetup } from '@/site-editor/setup';
import { designLocked } from '@/modules/onboarding/setup-state';
import { findDesignFamily } from '@/site-factory/families';

export const metadata: Metadata = { title: 'Tasarım · Site yönetimi' };

/**
 * Ofis › Site yönetimi › Tasarım: yalnızca KARAY'ın bu ofise izin verdiği (ve global açık) aileler
 * listelenir; diğer ailelerin verisi bu sayfanın HTML'ine/JS'ine girmez (sunucuda süzülür). Aile
 * TASLAĞA uygulanır; önizleyip yayınlayınca sitede görünür. Tema ve varyantlar aynı formla düzenlenir.
 */
export default async function Page() {
  const { ctx, site } = await getOfficeSite();
  // PILOT · ilk kurulumda seçilen tasarım kilitli: aile ve tema seçicileri gösterilmez (sunucu işlemi ve veritabanı da reddeder)
  if (designLocked((await getOrgSetup(ctx.supabase, ctx.org.id)).setup)) {
    const current = findDesignFamily(site.published.style.origin?.family ?? '');
    return (
      <div className="rounded-2xl border border-border bg-surface px-5 py-4 text-[13.5px]" data-testid="design-locked">
        <p className="font-semibold">Tasarımınız ilk kurulumda seçildi{current ? `: ${current.name}` : ''}.</p>
        <p className="mt-1 text-muted-foreground">
          Tasarım, palet (renkler) ve yazı tipi kurulumda seçildi; değişiklik için KARAYS ile iletişime geçin. Logo, ofis adı, slogan, iletişim bilgileri,
          sayfa metinleri, menü, üst bölüm, alt bölüm ve SEO ayarlarını ilgili sekmelerden düzenlemeye devam edebilirsiniz.
        </p>
      </div>
    );
  }
  const access = await selectableFamilies(ctx.supabase, ctx.org.id);
  const d = site.draft;
  const families = familyOptions(d, access.families);
  const brand = previewBrand(site);
  const formKey = JSON.stringify([d.theme, d.style, d.colors]);
  return (
    <div className="space-y-10">
      {families.length > 0 ? (
        <div className="space-y-3">
          <DesignFamilyPicker families={families} brand={brand} darkAllowed={site.overrides.dark_mode === true} name={site.brand.display_name} real={{ kind: 'office', base: '/site-onizleme/ofis' }} />
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/tasarim/onizleme">
              <Eye /> Tasarımları sitenizin verisiyle önizle
            </Link>
          </Button>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-2xl bg-surface-muted px-5 py-4 text-[13.5px] leading-relaxed text-foreground" data-testid="no-families">
          <Info className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" aria-hidden />
          <p>Ofisiniz için açılmış bir tasarım ailesi yok. Yeni tasarımlar için KARAYS ile iletişime geçin. Tema ve varyantları aşağıdan düzenleyebilirsiniz.</p>
        </div>
      )}
      <ThemeForm key={formKey} draft={site.draft} brand={brand} darkAllowed={site.overrides.dark_mode === true} name={site.brand.display_name} />
    </div>
  );
}
