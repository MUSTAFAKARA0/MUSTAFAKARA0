import { getT } from '#i18n';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { notFound } from 'next/navigation';
import { isUuid } from '@/lib/utils';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { planAdi } from '@/i18n/konsol-plan';
import { SITE_AYAR_MODULLERI } from '@/i18n/panel-moduller';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { FeaturesForm, type FeatureRow } from '@/components/platform/site/features-form';
import { getSiteAdmin } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.ozellikler');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/ozellikler'>) {
  await konsolDili();
  const t = getT(SITE_AYRINTI);
  const session = await requireSuperAdminPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Site kaydı ve plan varsayılanları (geçersiz kılma olmadan) paralel okunur
  const [siteAdmin, { data: sub }] = await Promise.all([
    getSiteAdmin(session, id),
    session.supabase
      .from('subscriptions')
      .select('plan:plans(id, name, crm_enabled, analytics_enabled, pdf_enabled, custom_domain_enabled)')
      .eq('organization_id', id)
      .in('status', ['trialing', 'active', 'past_due'])
      .limit(1)
      .maybeSingle(),
  ]);
  if (!siteAdmin) notFound();
  const site = siteAdmin;
  const plan = sub?.plan ?? null;
  const planLabel = plan ? t('plan', { ad: planAdi(getT(KONSOL_KABUK), plan) }) : t('planYok');
  const rows: FeatureRow[] = [
    { key: 'crm', label: 'CRM', description: t('ozellik.crm'), base: plan?.crm_enabled ?? false, baseLabel: planLabel },
    { key: 'analytics', label: t('ozellikAdi.analytics'), description: t('ozellik.analytics'), base: plan?.analytics_enabled ?? false, baseLabel: planLabel },
    { key: 'pdf', label: t('ozellikAdi.pdf'), description: t('ozellik.pdf'), base: plan?.pdf_enabled ?? false, baseLabel: planLabel },
    { key: 'custom_domain', label: t('ozellikAdi.custom_domain'), description: t('ozellik.custom_domain'), base: plan?.custom_domain_enabled ?? false, baseLabel: planLabel },
    { key: 'blog', label: t('ozellikAdi.blog'), description: t('ozellik.blog'), base: true, baseLabel: t('varsayilan') },
    { key: 'valuation', label: t('ozellikAdi.valuation'), description: t('ozellik.valuation'), base: true, baseLabel: t('varsayilan') },
    { key: 'whatsapp', label: 'WhatsApp', description: t('ozellik.whatsapp'), base: true, baseLabel: t('varsayilan') },
    { key: 'favorites', label: t('ozellikAdi.favorites'), description: t('ozellik.favorites'), base: true, baseLabel: t('varsayilan') },
    { key: 'advanced_seo', label: t('ozellikAdi.advanced_seo'), description: t('ozellik.advanced_seo'), base: true, baseLabel: t('varsayilan') },
    { key: 'dark_mode', label: t('ozellikAdi.dark_mode'), description: t('ozellik.dark_mode'), base: false, baseLabel: t('varsayilan') },
  ];
  return (
    <PanelSozluk moduller={SITE_AYAR_MODULLERI}>
      <FeaturesForm orgId={site.org.id} rows={rows} initial={site.overrides} />
    </PanelSozluk>
  );
}
