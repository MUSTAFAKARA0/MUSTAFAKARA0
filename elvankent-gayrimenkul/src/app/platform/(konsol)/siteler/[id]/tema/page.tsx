import { getT } from '#i18n';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { brandingUrl } from '@/modules/media/variants';
import { ThemeForm } from '@/components/site-editor/appearance-forms';
import { DesignFamilyPicker } from '@/components/site-editor/design-family-picker';
import { FamilyAccessForm } from '@/components/platform/site/family-access-form';
import { disabledFamilies, grantedFamilies } from '@/modules/platform/design-access';
import { DESIGN_FAMILIES } from '@/site-factory/families';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_TEMA_MODULLERI } from '@/i18n/panel-moduller';
import { tasarimMetni, temaMetinleri } from '@/site-editor/tasarim-metni';
import { familyOptions } from '@/site-editor/families';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.tema');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/tema'>) {
  await konsolDili();
  const t = getT(SITE_AYRINTI);
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  const [access, global] = await Promise.all([grantedFamilies(session.supabase, site.org.id), disabledFamilies(session.supabase)]);
  const brand = { primary_color: site.brand.primary_color, accent_color: site.brand.accent_color, logoUrl: brandingUrl(site.brand.logo_url), tagline: site.brand.tagline };
  const d = site.draft;
  const families = familyOptions(d);
  // Aile uygulanınca form yeni taslakla yeniden başlar (eski durum kaydedilip aileyi geri almasın)
  const formKey = JSON.stringify([d.theme, d.style, d.colors]);
  return (
    <PanelSozluk moduller={SITE_TEMA_MODULLERI}>
      <div className="space-y-10">
        <DesignFamilyPicker
          families={families}
          brand={brand}
          darkAllowed={site.overrides.dark_mode === true}
          name={site.brand.display_name}
          real={{ kind: 'platform', siteType: d.style.origin?.siteType ?? 'real-estate-office', city: site.brand.address_city ?? undefined }}
          description={t('temaAciklama')}
        />
        <FamilyAccessForm
          orgId={site.org.id}
          available={access.available}
          granted={access.granted}
          families={DESIGN_FAMILIES.map((f) => ({ id: f.id, name: tasarimMetni(`aile.${f.id}.ad`, f.name), disabled: global.disabled.has(f.id) }))}
        />
        <ThemeForm
          key={formKey}
        draft={site.draft}
        brand={brand}
        darkAllowed={site.overrides.dark_mode === true}
        name={site.brand.display_name}
        temalar={temaMetinleri()}
      />
      </div>
    </PanelSozluk>
  );
}
