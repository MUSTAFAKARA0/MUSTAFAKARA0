import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { ALAN_ADI_ISLEM } from '@/i18n/tr/panel/alan-adi-islem';
import { ExternalLink } from 'lucide-react';
import { Panel } from '@/components/panel/ui';
import { DomainManager } from '@/components/domains/domain-manager';
import {
  addOfficeDomain,
  connectOfficeDomain,
  removeOfficeDomain,
  rotateOfficeDomainVerification,
  setPrimaryOfficeDomain,
  verifyOfficeDomain,
} from '@/app/actions/admin-domains';
import { listDomains } from '@/modules/domains/service';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { ALAN_ADI_MODULLERI } from '@/i18n/panel-moduller';
import { getTenant } from '@/platform/tenant/tenant';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';

export const generateMetadata = panelBasligi(ALAN_ADI_ISLEM, 'sayfaBasligi');

/**
 * Özel alan adı (P0.5): ofis kendi alan adını ekler, TXT kaydıyla doğrular ve KARAY'a
 * yönlendirir. Organizasyon oturumdan gelir (settings.manage); başka ofisin alan adı görünmez.
 */
export default async function Page() {
  const t = await panelT(ALAN_ADI_ISLEM);
  const { ctx, site } = await getOfficeSite();
  const [domains, tenant] = await Promise.all([
    listDomains({ userId: ctx.user.id, platform: false }, ctx.org.id),
    site.org.status === 'active' ? getTenant(site.org.slug) : Promise.resolve(null),
  ]);
  const canAdd = ctx.hasFeature('domain.custom');
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel title={t('alanAdlari')} description={t('alanAdlariAciklama')}>
        <PanelSozluk moduller={ALAN_ADI_MODULLERI}>
        <DomainManager
          domains={domains}
          fallbackUrl={tenant?.siteAddress ?? null}
          canAdd={canAdd}
          addDisabledReason={t('hata.plan_feature_disabled')}
          actions={{
            add: addOfficeDomain,
            verify: verifyOfficeDomain,
            connect: connectOfficeDomain,
            rotate: rotateOfficeDomainVerification,
            primary: setPrimaryOfficeDomain,
            remove: removeOfficeDomain,
          }}
        />
        </PanelSozluk>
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
            <p className="text-sm text-muted-foreground">{t('yayindaDegil')}</p>
          )}
        </Panel>
        <Panel title={t('nasil')}>
          <ol className="list-decimal space-y-2 pl-5 text-[13.5px] text-foreground/85">
            <li>{t('adim1')}</li>
            <li>{t('adim2')}</li>
            <li>{t('adim3')}</li>
            <li>{t('adim4')}</li>
          </ol>
        </Panel>
      </aside>
    </div>
  );
}
