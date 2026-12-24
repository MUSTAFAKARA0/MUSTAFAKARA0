import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { ShieldCheck } from 'lucide-react';
import { AuditList } from '@/components/panel/audit-list';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { getFormat } from '@/hooks/use-format';
import { DENETIM } from '@/i18n/tr/panel/denetim';
import { GUVENLIK } from '@/i18n/tr/panel/guvenlik';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { AUDIT_CATEGORIES, auditCategories, type AuditCategory } from '@/modules/audit/labels';
import { listAuditLogs } from '@/modules/audit/queries';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(GUVENLIK, 'baslik');

const DAYS = [1, 7, 30, 90];

export default async function SecurityLogPage({ searchParams }: PageProps<'/admin/guvenlik'>) {
  const ctx = await requirePagePermission('audit.read');
  const t = getT(GUVENLIK);
  const kategoriler = auditCategories(getT(DENETIM));
  const { formatNumber } = getFormat();
  const sp = await searchParams;
  const category = (Object.keys(AUDIT_CATEGORIES) as AuditCategory[]).find((c) => c === firstParam(sp.kategori));
  const days = DAYS.includes(Number(firstParam(sp.tarih))) ? Number(firstParam(sp.tarih)) : undefined;
  const actorId = firstParam(sp.kisi);
  const q = firstParam(sp.q);
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  const [{ rows, total, pageCount }, { data: members }] = await Promise.all([
    listAuditLogs(ctx.supabase, { orgId: ctx.org.id, category, actorId, days, q, page }),
    ctx.supabase.rpc('list_org_members', { p_org: ctx.org.id }),
  ]);
  const filtered = Boolean(category || days || actorId || q);
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = firstParam(v);
      if (value && k !== 'sayfa') params.set(k, value);
    }
    if (p > 1) params.set('sayfa', String(p));
    const qs = params.toString();
    return qs ? `/admin/guvenlik?${qs}` : '/admin/guvenlik';
  };

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
      />
      <Panel bodyClassName="p-0 sm:p-0">
        <form action="/admin/guvenlik" className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-5" aria-label={t('suzgecler')}>
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="log-q" className="sr-only">
              {t('ara')}
            </label>
            <Input id="log-q" name="q" defaultValue={q} placeholder={t('araOrnek')} className="h-10" />
          </div>
          <div>
            <label htmlFor="log-kategori" className="sr-only">
              {t('kategori')}
            </label>
            <Select id="log-kategori" name="kategori" defaultValue={category ?? ''} className="h-10">
              <option value="">{t('tumIslemler')}</option>
              {(Object.keys(AUDIT_CATEGORIES) as AuditCategory[])
                .filter((c) => c !== 'platform')
                .map((c) => (
                  <option key={c} value={c}>
                    {kategoriler[c].label}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <label htmlFor="log-kisi" className="sr-only">
              {t('kisi')}
            </label>
            <Select id="log-kisi" name="kisi" defaultValue={actorId ?? ''} className="h-10">
              <option value="">{t('tumKisiler')}</option>
              {(members ?? []).map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name || m.email || t('kullanici')}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="log-tarih" className="sr-only">
              {t('tarih')}
            </label>
            <Select id="log-tarih" name="tarih" defaultValue={days ? String(days) : ''} className="h-10">
              <option value="">{t('tumZamanlar')}</option>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? t('son24') : t('sonGun', { n: d })}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="h-10 flex-1">
              {t('filtrele')}
            </Button>
            {filtered && (
              <Button asChild size="sm" variant="ghost" className="h-10">
                <Link href="/admin/guvenlik">{t('temizle')}</Link>
              </Button>
            )}
          </div>
        </form>
        {rows.length === 0 ? (
          <EmptyPanel icon={ShieldCheck} title={filtered ? t('bosSuzgec') : t('bos')} />
        ) : (
          <>
            <AuditList rows={rows} />
            <p className="border-t border-border px-6 py-3 text-[12.5px] text-muted-foreground">{t('kayitSayisi', { n: formatNumber(total) })}</p>
          </>
        )}
      </Panel>
      <Pagination page={page} pageCount={pageCount} hrefFor={hrefFor} />
    </>
  );
}
