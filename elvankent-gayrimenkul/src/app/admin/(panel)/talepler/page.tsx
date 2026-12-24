import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { Inbox, Phone, Search } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { EmptyFiltered } from '@/components/panel/empty-filtered';
import { NewLeadDialog } from '@/components/admin/crm/new-lead-dialog';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, TableWrap, Td, Th, Tr, ToneStatus } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { YENI_TALEP_MODULLERI } from '@/i18n/panel-moduller';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { TALEPLER } from '@/i18n/tr/panel/talepler';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { vurgula } from '@/i18n/vurgula';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { cn, firstParam, parsePositiveInt } from '@/lib/utils';
import { getMembers, getPickerOptions, leadStatusCounts, listLeads, type LeadSource, type LeadStatus } from '@/modules/crm/admin-queries';
import { getCrmMode } from '@/modules/crm/customers';
import { LEAD_SOURCES, LEAD_STATUS_TONES, LEAD_STATUSES } from '@/modules/crm/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(TALEPLER, 'baslik');

export default async function LeadsPage({ searchParams }: PageProps<'/admin/talepler'>) {
  const ctx = await requirePagePermission('leads.read');
  const t = getT(TALEPLER);
  const tCrm = getT(CRM);
  const { formatDate, formatDateTime, formatNumber, formatPhoneDisplay, formatRelativeDate } = getFormat();
  const durumlar = etiketHaritasi(CRM, 'talepDurumu', tCrm);
  const kaynaklar = etiketHaritasi(CRM, 'talepKaynagi', tCrm);
  const amaclar = etiketHaritasi(CRM, 'talepAmaci', tCrm);
  const sp = await searchParams;
  const status = LEAD_STATUSES.includes(firstParam(sp.durum) as LeadStatus) ? (firstParam(sp.durum) as LeadStatus) : undefined;
  const source = LEAD_SOURCES.includes(firstParam(sp.kaynak) as LeadSource) ? (firstParam(sp.kaynak) as LeadSource) : undefined;
  const assigned = ['me', 'none'].includes(firstParam(sp.atanan) ?? '') ? (firstParam(sp.atanan) as 'me' | 'none') : undefined;
  const deleted = firstParam(sp.durum) === 'silinen';
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  const q = firstParam(sp.q);
  const customerId = firstParam(sp.musteri);
  // P2-E: analitik ekranından gelen dönem (oluşturma tarihi, İstanbul günü)
  const isDay = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
  const createdFrom = isDay(firstParam(sp.bas));
  const createdTo = isDay(firstParam(sp.bit));

  const [{ rows, pageCount, total }, counts, members, crmMode, picker] = await Promise.all([
    listLeads(ctx, { status, source, assigned, q, page, deleted, customerId, createdFrom, createdTo }),
    leadStatusCounts(ctx),
    getMembers(ctx),
    getCrmMode(ctx),
    ctx.can('leads.create') ? getPickerOptions(ctx) : Promise.resolve({ customers: [], properties: [] }),
  ]);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  // P2-A: atama yetkisi yoksa ('own'/'own_pool' danışmanı) yeni kayıt yalnız kendisine atanabilir
  const assignable = crmMode.canAssign ? members : members.filter((m) => m.id === ctx.user.id);

  const hrefWith = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = firstParam(v);
      if (value) params.set(k, value);
    }
    params.delete('sayfa');
    for (const [k, v] of Object.entries(changes)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    const qs = params.toString();
    return qs ? `/admin/talepler?${qs}` : '/admin/talepler';
  };

  const tabs: { value: string | null; label: string; count?: number }[] = [
    { value: null, label: getT(PANEL_ORTAK)('tumu'), count: counts.all },
    ...LEAD_STATUSES.map((s) => ({ value: s, label: durumlar[s], count: counts[s] })),
    ...(ctx.can('leads.delete') ? [{ value: 'silinen', label: t('silinenler') }] : []),
  ];
  const activeTab = deleted ? 'silinen' : (status ?? null);

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        breadcrumbs={[{ label: t('ofisPaneli'), href: '/admin' }, { label: t('baslik') }]}
        description={t('aciklama')}
        actions={
          ctx.can('leads.create') && (
            <PanelSozluk moduller={YENI_TALEP_MODULLERI}>
              <NewLeadDialog customers={picker.customers} properties={picker.properties} members={assignable} />
            </PanelSozluk>
          )
        }
      />

      {(createdFrom || createdTo) && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <span>
            {vurgula(t('donemSayisi', { adet: formatNumber(total) }), formatNumber(total), <strong className="numeric text-foreground">{formatNumber(total)}</strong>)} · {t('olusturmaTarihi')}{' '}
            <strong className="text-foreground">{createdFrom ? formatDate(`${createdFrom}T12:00:00Z`) : '…'}</strong> –{' '}
            <strong className="text-foreground">{createdTo ? formatDate(`${createdTo}T12:00:00Z`) : '…'}</strong>
          </span>
          <Link href={hrefWith({ bas: null, bit: null })} className="font-semibold text-foreground underline underline-offset-4">
            {t('tarihSuzgeciKaldir')}
          </Link>
        </p>
      )}
      <nav aria-label={t('durumSekmeleri')} className="tab-strip scrollbar-none relative -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {tabs.map((tab) => {
          const active = tab.value === activeTab;
          return (
            <Link
              key={tab.label}
              href={hrefWith({ durum: tab.value })}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition sm:min-h-10',
                active ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
              )}
            >
              {tab.label}
              {tab.count !== undefined && <span className={cn('numeric rounded-full px-1.5 text-[11.5px]', active ? 'bg-white/15' : 'bg-surface-muted')}>{tab.count}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="rounded-2xl border border-border bg-surface shadow-[var(--shadow-1)]">
        <form action="/admin/talepler" method="get" className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-5">
          {status && <input type="hidden" name="durum" value={status} />}
          {createdFrom && <input type="hidden" name="bas" value={createdFrom} />}
          {createdTo && <input type="hidden" name="bit" value={createdTo} />}
          {customerId && <input type="hidden" name="musteri" value={customerId} />}
          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="lead-q" className="sr-only">
              {t('talepAra')}
            </label>
            <input
              id="lead-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t('aramaIpucu')}
              maxLength={60}
              className="h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-10 text-base sm:text-sm focus:border-primary focus:ring-4 focus:ring-primary/12 focus:outline-none"
            />
          </div>
          <Select name="kaynak" defaultValue={source ?? ''} aria-label={t('kaynak')} className="h-11 sm:w-48">
            <option value="">{t('tumKaynaklar')}</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>
                {kaynaklar[s]}
              </option>
            ))}
          </Select>
          <Select name="atanan" defaultValue={assigned ?? ''} aria-label={t('sorumlu')} className="h-11 sm:w-52">
            <option value="">{t('tumSorumlular')}</option>
            <option value="me">{t('banaAtananlar')}</option>
            <option value="none">{t('atanmamis')}</option>
          </Select>
          <Button type="submit" variant="outline">
            {t('filtrele')}
          </Button>
        </form>

        {rows.length === 0 ? (
          q || source || assigned || createdFrom || createdTo ? (
            <EmptyFiltered clearHref={hrefWith({ q: null, kaynak: null, atanan: null, bas: null, bit: null })} title={t('bos')} />
          ) : (
            <EmptyPanel icon={Inbox} title={t('bos')} description={t('bosAciklama')} />
          )
        ) : (
          <TableWrap caption={t('baslik')} cards inlineLabels zebra className="pn-cards [&_table]:min-w-[860px]">
            <thead role="rowgroup" className="border-b border-border bg-surface-muted/50">
              <Tr>
                <Th>{t('adTelefon')}</Th>
                <Th>{t('ilan')}</Th>
                <Th>{t('kaynak')}</Th>
                <Th>{t('durum')}</Th>
                <Th>{t('tarih')}</Th>
                <Th>
                  <span className="sr-only">{t('hizliIslemler')}</span>
                </Th>
              </Tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-border">
              {rows.map((r) => {
                const name = r.customer?.name ?? t('isimsiz');
                const tel = telHref(r.customer?.phone);
                const wa = whatsappHref(r.customer?.phone);
                return (
                  <Tr key={r.id} className="hover:bg-surface-muted/50">
                    <Td label={t('adTelefon')} className="max-w-72">
                      <div className="flex items-start gap-3">
                        {/* Baş harf: satırı göz ucuyla bulmak için (ofis renginin yumuşak tonu; dekoratif) */}
                        <span className="pn-initial" aria-hidden>
                          {name.trim().charAt(0).toLocaleUpperCase('tr-TR') || '?'}
                        </span>
                        <div className="min-w-0">
                          <Link href={`/admin/talepler/${r.id}`} className="text-[0.9375rem] font-semibold hover:underline">
                            {name}
                          </Link>
                          <p className="numeric mt-0.5 text-[0.8125rem] text-muted-foreground">
                            {[r.customer?.phone ? formatPhoneDisplay(r.customer.phone) : null, r.customer?.email].filter(Boolean).join(' · ') || '—'}
                          </p>
                          {r.message && <p className="mt-1 line-clamp-1 text-[0.8125rem] text-muted-foreground">{r.message}</p>}
                        </div>
                      </div>
                    </Td>
                    <Td label={t('ilan')} className="max-w-64">
                      <p className="line-clamp-2 text-[13.5px] text-foreground/85">
                        {r.property ? (
                          <>
                            <span className="numeric font-medium">{r.property.referenceNo}</span> · {r.property.title}
                          </>
                        ) : r.intent ? (
                          amaclar[r.intent]
                        ) : (
                          t('genelTalep')
                        )}
                      </p>
                    </Td>
                    <Td label={t('kaynak')} className="text-[13px] text-muted-foreground">
                      <div>
                        {kaynaklar[r.source]}
                        {r.assignedTo && <span className="block text-[12px]">{t('sorumluAdli', { ad: memberName.get(r.assignedTo) ?? '—' })}</span>}
                      </div>
                    </Td>
                    <Td label={t('durum')}>
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <ToneStatus tone={LEAD_STATUS_TONES[r.status]}>{durumlar[r.status]}</ToneStatus>
                        {r.deletedAt && <Badge variant="danger">{t('silindi')}</Badge>}
                      </span>
                    </Td>
                    <Td label={t('tarih')} className="text-[13px] whitespace-nowrap text-muted-foreground">
                      <div>
                        <span title={formatDateTime(r.createdAt)}>{formatRelativeDate(r.createdAt)}</span>
                        {r.nextFollowUpAt && <span className="block font-semibold text-warning">{t('takipTarihi', { tarih: formatDateTime(r.nextFollowUpAt) })}</span>}
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {tel && (
                          <a href={tel} aria-label={t('kisiyiAra', { ad: name })} className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-surface-muted hover:text-foreground sm:size-9">
                            <Phone className="size-[18px]" aria-hidden />
                          </a>
                        )}
                        {wa && (
                          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={t('kisiyeYaz', { ad: name })} className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-surface-muted hover:text-whatsapp sm:size-9">
                            <WhatsAppIcon className="size-[18px]" aria-hidden />
                          </a>
                        )}
                      </span>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </div>
      <Pagination page={page} pageCount={pageCount} hrefFor={(n) => (n > 1 ? `${hrefWith({})}${hrefWith({}).includes('?') ? '&' : '?'}sayfa=${n}` : hrefWith({}))} />
    </>
  );
}
