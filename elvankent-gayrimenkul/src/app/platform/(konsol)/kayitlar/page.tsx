import { getT } from '#i18n';
import { KONSOL_SAYFALARI } from '@/i18n/tr/konsol/sayfalar';
import Link from '@/components/common/intent-link';
import { ShieldCheck } from 'lucide-react';
import { AuditList } from '@/components/panel/audit-list';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { getFormat } from '@/hooks/use-format';
import { DENETIM } from '@/i18n/tr/panel/denetim';
import { firstParam, isUuid, parsePositiveInt } from '@/lib/utils';
import { AUDIT_CATEGORIES, auditCategories, type AuditCategory } from '@/modules/audit/labels';
import { listAuditLogs } from '@/modules/audit/queries';
import { listPlatformOrgs } from '@/modules/platform/queries';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_SAYFALARI, 'kayitlar.baslik');

const DAYS = [1, 7, 30, 90];

export default async function PlatformLogsPage({ searchParams }: PageProps<'/platform/kayitlar'>) {
  await konsolDili();
  const t = getT(KONSOL_SAYFALARI);
  const { formatNumber } = getFormat();
  const kategoriler = auditCategories(getT(DENETIM));
  const session = await requireSuperAdminPage();
  const sp = await searchParams;
  const orgParam = firstParam(sp.org);
  const orgId = orgParam === 'platform' ? null : isUuid(orgParam) ? orgParam : undefined;
  const category = (Object.keys(AUDIT_CATEGORIES) as AuditCategory[]).find((c) => c === firstParam(sp.kategori));
  const days = DAYS.includes(Number(firstParam(sp.tarih))) ? Number(firstParam(sp.tarih)) : undefined;
  const q = firstParam(sp.q);
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  const [orgs, { rows, total, pageCount }] = await Promise.all([listPlatformOrgs(session), listAuditLogs(session.supabase, { orgId, category, days, q, page })]);
  const orgNames = new Map(orgs.map((o) => [o.id, o.name]));
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = firstParam(v);
      if (value && k !== 'sayfa') params.set(k, value);
    }
    if (p > 1) params.set('sayfa', String(p));
    const qs = params.toString();
    return qs ? `/platform/kayitlar?${qs}` : '/platform/kayitlar';
  };

  return (
    <>
      <AdminPageHeader title={t('kayitlar.baslik')} description={t('kayitlar.aciklama')} />
      <Panel bodyClassName="p-0 sm:p-0">
        <form action="/platform/kayitlar" className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-5" aria-label={t('kayitlar.suzgec')}>
          <div>
            <label htmlFor="pl-q" className="sr-only">
              {t('kayitlar.ara')}
            </label>
            <Input id="pl-q" name="q" defaultValue={q} placeholder={t('kayitlar.araIpucu')} className="h-10" />
          </div>
          <div>
            <label htmlFor="pl-org" className="sr-only">
              {t('kayitlar.ofis')}
            </label>
            <Select id="pl-org" name="org" defaultValue={orgParam ?? ''} className="h-10">
              <option value="">{t('kayitlar.tumOfisler')}</option>
              <option value="platform">{t('kayitlar.yalnizPlatform')}</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="pl-kategori" className="sr-only">
              {t('kayitlar.kategori')}
            </label>
            <Select id="pl-kategori" name="kategori" defaultValue={category ?? ''} className="h-10">
              <option value="">{t('kayitlar.tumIslemler')}</option>
              {(Object.keys(AUDIT_CATEGORIES) as AuditCategory[]).map((c) => (
                <option key={c} value={c}>
                  {kategoriler[c].label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="pl-tarih" className="sr-only">
              {t('kayitlar.tarih')}
            </label>
            <Select id="pl-tarih" name="tarih" defaultValue={days ? String(days) : ''} className="h-10">
              <option value="">{t('kayitlar.tumZamanlar')}</option>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? t('kayitlar.son24') : t('kayitlar.sonGun', { n: d })}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="h-10 flex-1">
              {t('kayitlar.filtrele')}
            </Button>
            <Button asChild size="sm" variant="ghost" className="h-10">
              <Link href="/platform/kayitlar">{t('kayitlar.temizle')}</Link>
            </Button>
          </div>
        </form>
        {rows.length === 0 ? (
          <EmptyPanel icon={ShieldCheck} title={t('kayitlar.bos')} />
        ) : (
          <>
            <AuditList rows={rows} orgNames={orgNames} linkTargets={false} />
            <p className="border-t border-border px-6 py-3 text-[12.5px] text-muted-foreground">{t('kayitlar.sayi', { n: formatNumber(total) })}</p>
          </>
        )}
      </Panel>
      <Pagination page={page} pageCount={pageCount} hrefFor={hrefFor} />
    </>
  );
}
