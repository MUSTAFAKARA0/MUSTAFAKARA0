import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { MARKA_MODULLERI } from '@/i18n/panel-moduller';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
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

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'siteYonetimi');

/**
 * Genel: firma kimliği, marka renkleri ve marka görselleri. P0.2: görseller de TASLAĞA yüklenir;
 * canlı site yayına kadar eski görseli gösterir, önizleme yenisini gösterir.
 */
export default async function Page() {
  const t = await panelT(SITE_YONETIMI);
  const { ctx, site } = await getOfficeSite();
  // PILOT · kurulumda seçilen renkler kilitli: ana / vurgu rengi salt okunur (ad, slogan, logo, iletişim serbest)
  const colorsLocked = designLocked((await getOrgSetup(ctx.supabase, ctx.org.id)).setup);
  const s = site.brand;
  const pending = Object.keys(site.draft.brand);
  const hint = (col: string) => (pending.includes(col) ? ` · ${t('taslakta')}` : '');
  return (
    <PanelSozluk moduller={MARKA_MODULLERI}>
      <div className="space-y-6">
        <SectionNav
          items={[
            { id: 'marka-identity', label: t('firmaKimligi') },
            { id: 'marka-renkleri', label: t('markaRenkleri') },
            { id: 'logo-ve-gorseller', label: t('logoVeGorseller') },
          ]}
        />
        <BrandForm groups={['identity', 'colors']} initial={brandValues(site.brand)} pendingFields={pending} colorsLocked={colorsLocked} />
        <Panel id="logo-ve-gorseller" variant="form-section" title={t('logoVeGorseller')} description={t('logoVeGorsellerAciklama')}>
          <div className="grid gap-6 lg:grid-cols-2">
            <BrandingImageField removeAction={removeBrandingImage} kind="logo" label={t('logo')} url={brandingUrl(s.logo_url)} hint={`${t('logoIpucu')}${hint('logo_url')}`} />
            <BrandingImageField
              removeAction={removeBrandingImage}
              kind="logo_mobile"
              label={t('mobilLogo')}
              url={brandingUrl(s.logo_mobile_url)}
              hint={`${t('mobilLogoIpucu')}${hint('logo_mobile_url')}`}
              previewClassName="h-24 w-24"
            />
            <BrandingImageField removeAction={removeBrandingImage} kind="favicon" label={t('siteSimgesi')} url={brandingUrl(s.favicon_url)} hint={`${t('siteSimgesiIpucu')}${hint('favicon_url')}`} previewClassName="size-24" />
            <BrandingImageField
              removeAction={removeBrandingImage}
              kind="hero"
              label={t('anaSayfaGorseli')}
              url={brandingUrl(s.hero_image_url)}
              hint={`${t('anaSayfaGorseliIpucu')}${hint('hero_image_url')}`}
              previewClassName="aspect-[16/9] w-full max-w-sm"
              stacked
            />
          </div>
        </Panel>
      </div>
    </PanelSozluk>
  );
}
