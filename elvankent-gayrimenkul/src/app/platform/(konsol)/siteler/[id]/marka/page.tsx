import { getT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { Panel } from '@/components/panel/ui';
import { BrandingImageField } from '@/components/panel/branding-image-field';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { MARKA_MODULLERI } from '@/i18n/panel-moduller';
import { BrandForm } from '@/components/site-editor/brand-form';
import { brandingUrl } from '@/modules/media/variants';
import { brandValues } from '@/site-editor/brand-values';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.marka');

const FORMATS = (t: T<typeof SITE_AYRINTI.tr>) => t('bicimler');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/marka'>) {
  await konsolDili();
  const t = getT(SITE_AYRINTI);
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  // Taslaktaki etkin değerler (canlı + bekleyen değişiklikler)
  const s = site.brand;
  const pending = Object.keys(site.draft.brand);
  const pendingHint = (col: string) => (pending.includes(col) ? ` · ${t('taslakta')}` : '');
  return (
    <PanelSozluk moduller={MARKA_MODULLERI}>
      <div className="space-y-6">
        <Panel title={t('gorseller')} description={t('gorsellerAciklama')}>
          <div className="grid gap-6 lg:grid-cols-2">
            <BrandingImageField orgId={site.org.id} kind="logo" label={t('gorsel.logo')} url={brandingUrl(s.logo_url)} hint={t('logoIpucu', { bicimler: FORMATS(t), taslak: pendingHint('logo_url') })} />
            <BrandingImageField
              orgId={site.org.id}
              kind="logo_mobile"
              label={t('gorsel.mobil')}
              url={brandingUrl(s.logo_mobile_url)}
              hint={t('mobilIpucu', { taslak: pendingHint('logo_mobile_url') })}
              previewClassName="h-24 w-24"
            />
            <BrandingImageField orgId={site.org.id} kind="favicon" label={t('gorsel.simge')} url={brandingUrl(s.favicon_url)} hint={t('simgeIpucu', { taslak: pendingHint('favicon_url') })} previewClassName="size-24" />
            <BrandingImageField orgId={site.org.id} kind="og" label={t('gorsel.paylasim')} url={brandingUrl(s.og_image_url)} hint={t('paylasimIpucu', { taslak: pendingHint('og_image_url') })} previewClassName="aspect-[1200/630] w-full max-w-sm" stacked />
            <BrandingImageField orgId={site.org.id} kind="hero" label={t('gorsel.anaSayfa')} url={brandingUrl(s.hero_image_url)} hint={t('anaSayfaIpucu', { taslak: pendingHint('hero_image_url') })} previewClassName="aspect-[16/9] w-full max-w-sm" stacked />
          </div>
        </Panel>
        <BrandForm
          pendingFields={pending}
          initial={brandValues(s)}
        />
      </div>
    </PanelSozluk>
  );
}
