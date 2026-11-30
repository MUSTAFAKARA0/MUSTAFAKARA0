import type { Metadata } from 'next';
import { removeBrandingImage } from '@/app/actions/admin-settings';
import { BrandingImageField } from '@/components/panel/branding-image-field';
import { Panel } from '@/components/panel/ui';
import { SectionNav } from '@/components/panel/section-nav';
import { BrandForm } from '@/components/site-editor/brand-form';
import { brandingUrl } from '@/modules/media/variants';
import { brandValues } from '@/site-editor/brand-values';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';
import { designLocked } from '@/modules/onboarding/setup-state';
import { getOrgSetup } from '@/site-editor/setup';

export const metadata: Metadata = { title: 'Site yönetimi' };

const FORMATS = 'PNG, JPG, WEBP veya güvenli SVG (sunucuda denetlenip optimize edilir).';

/**
 * Genel: firma kimliği, marka renkleri ve marka görselleri. P0.2: görseller de TASLAĞA yüklenir;
 * canlı site yayına kadar eski görseli gösterir, önizleme yenisini gösterir.
 */
export default async function Page() {
  const { ctx, site } = await getOfficeSite();
  // PILOT · kurulumda seçilen renkler kilitli: ana / vurgu rengi salt okunur (ad, slogan, logo, iletişim serbest)
  const colorsLocked = designLocked((await getOrgSetup(ctx.supabase, ctx.org.id)).setup);
  const s = site.brand;
  const pending = Object.keys(site.draft.brand);
  const hint = (col: string) => (pending.includes(col) ? ' · Taslakta: yayınlanınca sitede görünür.' : '');
  return (
    <div className="space-y-6">
      <SectionNav
        items={[
          { id: 'marka-identity', label: 'Firma kimliği' },
          { id: 'marka-renkleri', label: 'Marka renkleri' },
          { id: 'logo-ve-gorseller', label: 'Logo ve görseller' },
        ]}
      />
      <BrandForm groups={['identity', 'colors']} initial={brandValues(site.brand)} pendingFields={pending} colorsLocked={colorsLocked} />
      <Panel id="logo-ve-gorseller" variant="form-section" title="Logo ve görseller" description="Görseller taslağa yüklenir; önizlemede hemen, sitede yayınladığınızda görünür. Eski görseller silinmez (geri alma için saklanır).">
        <div className="grid gap-6 lg:grid-cols-2">
          <BrandingImageField removeAction={removeBrandingImage} kind="logo" label="Logo" url={brandingUrl(s.logo_url)} hint={`Yatay logo önerilir. ${FORMATS}${hint('logo_url')}`} />
          <BrandingImageField
            removeAction={removeBrandingImage}
            kind="logo_mobile"
            label="Mobil logo"
            url={brandingUrl(s.logo_mobile_url)}
            hint={`İsteğe bağlı; telefonda dar başlıkta gösterilir. Boşsa ana logo kullanılır.${hint('logo_mobile_url')}`}
            previewClassName="h-24 w-24"
          />
          <BrandingImageField removeAction={removeBrandingImage} kind="favicon" label="Site simgesi (favicon)" url={brandingUrl(s.favicon_url)} hint={`Kare görsel; 512×512 önerilir.${hint('favicon_url')}`} previewClassName="size-24" />
          <BrandingImageField
            removeAction={removeBrandingImage}
            kind="hero"
            label="Ana sayfa görseli"
            url={brandingUrl(s.hero_image_url)}
            hint={`Ana sayfanın üst bölümünde kullanılır.${hint('hero_image_url')}`}
            previewClassName="aspect-[16/9] w-full max-w-sm"
            stacked
          />
        </div>
      </Panel>
    </div>
  );
}
