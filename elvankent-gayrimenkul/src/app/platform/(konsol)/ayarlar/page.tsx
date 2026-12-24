import { getT } from '#i18n';
import { KONSOL_SAYFALARI } from '@/i18n/tr/konsol/sayfalar';
import { AdminPageHeader } from '@/components/panel/ui';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { KARAYS_AYARLARI_MODULLERI } from '@/i18n/panel-moduller';
import { KarayProfileForm } from '@/components/platform/karay-forms';
import { MonitoringTest } from '@/components/platform/monitoring-test';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_SAYFALARI, 'ayarlar.baslik');

/** KARAY (platform sahibi) kurumsal bilgileri: şirket sayfası iletişim, sosyal, SEO, bildirim */
export default async function KarayProfilePage() {
  await konsolDili();
  const t = getT(KONSOL_SAYFALARI);
  const session = await requireSuperAdminPage();
  const { data, error } = await session.supabase.from('platform_settings').select('*').eq('id', true).maybeSingle();
  const s = data;
  const v = (x: string | null | undefined) => x ?? '';
  return (
    <PanelSozluk moduller={KARAYS_AYARLARI_MODULLERI}>
      <>
        <AdminPageHeader
          title={t('ayarlar.baslik')}
          description={t('ayarlar.aciklama')}
          actions={
            <a href="/karay" target="_blank" rel="noopener noreferrer" className="text-[13.5px] font-semibold text-primary-ink hover:underline">
              {t('ayarlar.sayfayiGor')}
            </a>
          }
        />
        {error || !s ? (
          <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">{t('ayarlar.yuklenemedi')}</p>
        ) : (
          <KarayProfileForm
            initial={{
              company_name: s.company_name,
              tagline: v(s.tagline),
              contact_email: v(s.contact_email),
              contact_phone: v(s.contact_phone),
              whatsapp: v(s.whatsapp),
              address: v(s.address),
              city: v(s.city),
              website_url: v(s.website_url),
              linkedin_url: v(s.linkedin_url),
              instagram_url: v(s.instagram_url),
              x_url: v(s.x_url),
              youtube_url: v(s.youtube_url),
              seo_title: v(s.seo_title),
              seo_description: v(s.seo_description),
              indexable: s.indexable,
              lead_notify_emails: (s.lead_notify_emails ?? []).join(', '),
            }}
          />
        )}
        <MonitoringTest />
      </>
    </PanelSozluk>
  );
}
