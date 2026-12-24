import { getT } from '#i18n';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import { ExternalLink } from 'lucide-react';
import { Panel } from '@/components/panel/ui';
import { PlatformDomainsPanel } from '@/components/platform/domains-panel';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = konsolBasligi(SITE_AYRINTI, 'sayfa.alanAdi');

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/alan-adi'>) {
  await konsolDili();
  const t = getT(SITE_AYRINTI);
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  const tenant = site.org.status === 'active' ? await getTenant(site.org.slug) : null;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel title={t('alanAdlari')} description={t('alanAdlariAciklama')}>
        <PlatformDomainsPanel session={session} orgId={site.org.id} fallbackUrl={tenant?.siteAddress ?? null} />
      </Panel>
      <aside className="space-y-6">
        <Panel title={t('gecerliAdres')}>
          {tenant?.siteAddress ? (
            <a href={tenant.siteAddress} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-2 font-semibold break-all text-primary hover:underline">
              {tenant.siteAddress.replace(/^https?:\/\//, '')} <ExternalLink className="size-4 shrink-0" aria-hidden />
            </a>
          ) : tenant ? (
            <p className="text-sm text-muted-foreground">{t('adresYok')}</p>
          ) : (
            <p className="text-sm text-muted-foreground">{t('ofisKapali')}</p>
          )}
          <p className="mt-3 text-[12.5px] text-muted-foreground">{t('birincilAciklama')}</p>
        </Panel>
        <Panel title={t('nasilBaglanir')}>
          <ol className="list-decimal space-y-2 pl-5 text-[13.5px] text-foreground/85">
            <li>{t('baglan.1')}</li>
            <li>{t('baglan.2')}</li>
            <li>{t('baglan.3')}</li>
          </ol>
        </Panel>
      </aside>
    </div>
  );
}
