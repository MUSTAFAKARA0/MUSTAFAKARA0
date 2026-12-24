import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { MARKA_MODULLERI } from '@/i18n/panel-moduller';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { notFound } from 'next/navigation';
import { removeBrandingImage } from '@/app/actions/admin-settings';
import { BrandingImageField } from '@/components/panel/branding-image-field';
import { CompanyForm } from '@/components/admin/settings/company-form';
import { LicenseForm } from '@/components/admin/settings/license-form';
import { AdminPageHeader } from '@/components/panel/ui';
import { parseOpeningHours } from '@/modules/content/hours';
import { publicMapConfig } from '@/modules/maps/providers';
import { brandingUrl } from '@/modules/media/variants';
import { slugify } from '@/lib/slug';
import { initialMapCity } from '@/modules/properties/map-city';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import { getSiteAdmin } from '@/modules/platform/sites';
import { requirePagePermission } from '@/platform/auth/session';
import { designLocked } from '@/modules/onboarding/setup-state';
import { getOrgSetup } from '@/site-editor/setup';
import { pendingSectionLabels, SiteDraftStatus } from '@/components/admin/site-draft-status';

export const generateMetadata = panelBasligi(SITE_YONETIMI, 'markaVeGorunum');

/**
 * Ofis › Marka ve görünüm. P0.2: değerler TASLAKTAN okunur (canlı + bekleyen değişiklikler) ve
 * taslağa kaydedilir; canlı site yalnızca "Yayınla" ile değişir (KARAY ve /admin/site ile aynı
 * taslak, aynı yayın, aynı sürüm geçmişi).
 */
export default async function CompanySettingsPage() {
  const t = await panelT(SITE_YONETIMI);
  const ctx = await requirePagePermission('settings.manage');
  const [site, taxonomy, legal] = await Promise.all([
    getSiteAdmin(ctx, ctx.org.id),
    getTaxonomy(),
    // P0-8: '*' — bekleyen migration G uygulanmamışsa sütun yoktur; o zaman kart gösterilmez (sorgu hata vermez)
    ctx.supabase.from('organization_settings').select('*').eq('organization_id', ctx.org.id).maybeSingle(),
  ]);
  const licenseNo = legal.data && 'license_no' in legal.data ? ((legal.data as { license_no: string | null }).license_no ?? '') : null;
  if (!site) notFound();
  // PILOT · kurulumda seçilen renkler kilitli: ana / vurgu rengi salt okunur (ad, slogan, logo, iletişim serbest)
  const colorsLocked = designLocked((await getOrgSetup(ctx.supabase, ctx.org.id)).setup);
  const s = site.brand;
  const pending = new Set(Object.keys(site.draft.brand));
  const officeCity = slugify(s.address_city ?? '');
  const city = initialMapCity(taxonomy.cities.filter((c) => c.latitude !== null && c.longitude !== null), (c) => c.slug === officeCity);
  const str = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value));

  return (
    <PanelSozluk moduller={MARKA_MODULLERI}>
      <>
        <AdminPageHeader
          title={t('markaVeGorunum')}
          description={t('markaVeGorunumAciklama')}
        />
        <SiteDraftStatus site={site} labels={pendingSectionLabels(site)} />
        <CompanyForm
          draftToken={site.draftUpdatedAt}
          hasUnpublishedChanges={site.hasUnpublishedChanges}
          colorsLocked={colorsLocked}
          initial={{
            display_name: s.display_name,
            legal_name: str(s.legal_name),
            tagline: str(s.tagline),
            description: str(s.description),
            service_area: str(s.service_area),
            primary_color: s.primary_color,
            accent_color: s.accent_color,
            phone: str(s.phone),
            whatsapp: str(s.whatsapp),
            email: str(s.email),
            address_line: str(s.address_line),
            address_district: str(s.address_district),
            address_city: str(s.address_city),
            postal_code: str(s.postal_code),
            office_latitude: str(s.office_latitude),
            office_longitude: str(s.office_longitude),
            opening_hours: parseOpeningHours(s.opening_hours),
            working_hours_note: str(s.working_hours_note),
            instagram_url: str(s.instagram_url),
            facebook_url: str(s.facebook_url),
            x_url: str(s.x_url),
            youtube_url: str(s.youtube_url),
            linkedin_url: str(s.linkedin_url),
            tiktok_url: str(s.tiktok_url),
          }}
          map={publicMapConfig()}
          defaultCenter={city ? { lat: Number(city.latitude), lng: Number(city.longitude) } : { lat: 39.0, lng: 35.0 }}
          branding={
            <div className="grid gap-6 md:grid-cols-2">
              <BrandingImageField removeAction={removeBrandingImage}
                kind="logo"
                label={t('logo')}
                url={brandingUrl(s.logo_url)}
                hint={`${t('sirketLogoIpucu')}${pending.has('logo_url') ? ` · ${t('taslakta')}` : ''}`}
              />
              <BrandingImageField removeAction={removeBrandingImage}
                kind="favicon"
                label={t('siteSimgesi')}
                url={brandingUrl(s.favicon_url)}
                previewClassName="size-24"
                hint={`${t('sirketSimgeIpucu')}${pending.has('favicon_url') ? ` · ${t('taslakta')}` : ''}`}
              />
            </div>
          }
        />
        {licenseNo !== null && <LicenseForm initial={licenseNo} />}
      </>
    </PanelSozluk>
  );
}
