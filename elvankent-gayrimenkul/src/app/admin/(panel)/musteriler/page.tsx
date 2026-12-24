import { getT } from '#i18n';
import { MUSTERI_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { MUSTERILER } from '@/i18n/tr/panel/musteriler';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import Link from '@/components/common/intent-link';
import { MapPin, Search, Users, X } from 'lucide-react';
import { NewCustomerDialog } from '@/components/admin/crm/customer-form';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { getFormat } from '@/hooks/use-format';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { canReadCriteria, getCriteriaTaxonomy } from '@/modules/crm/criteria';
import { getAssignableMembers, getCrmMode, listCustomersV2, listTags } from '@/modules/crm/customers';
import { customerListHref, regionFromSearchParams, regionLabel } from '@/modules/crm/region-filter';
import { LIFECYCLE_STAGES, LIFECYCLE_TONES, isLifecycleStage } from '@/modules/crm/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(MUSTERILER, 'baslik');

const inputCls =
  'h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-10 text-base sm:text-sm focus:border-primary focus:ring-4 focus:ring-primary/12 focus:outline-none';

export default async function CustomersPage({ searchParams }: PageProps<'/admin/musteriler'>) {
  const ctx = await requirePagePermission('leads.read');
  if (!ctx.hasFeature('crm.customers')) return <CrmUpsell />;
  const t = getT(MUSTERILER);
  const tCrm = getT(CRM);
  const { formatDate, formatPhoneDisplay } = getFormat();
  const sp = await searchParams;
  const q = firstParam(sp.q);
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  const mode = await getCrmMode(ctx);
  // Profil filtreleri yalnız CM uygulanmışsa anlamlı (eski şemada yok sayılır ve gösterilmez)
  const stageParam = firstParam(sp.asama);
  const stage = mode.available && isLifecycleStage(stageParam) ? stageParam : undefined;
  const tag = (mode.available && firstParam(sp.etiket)) || undefined;
  const assigned = (mode.available && firstParam(sp.sorumlu)) || undefined;
  const archived = mode.available && firstParam(sp.arsiv) === '1';
  // Bölge süzgeci (il / ilçe / mahalle): yalnız kriterleri görebilen için; kimlikler hiyerarşiye göre doğrulanır (tutarsız alt düzey düşer)
  const regionEnabled = canReadCriteria(ctx);
  const tax = regionEnabled ? (await getCriteriaTaxonomy()).tax : null;
  const resolved = regionFromSearchParams(sp, regionEnabled, tax);
  const region = resolved.region;
  const [{ rows, total, pageCount, regionUnavailable }, tags, members] = await Promise.all([
    listCustomersV2(ctx, { q, page, stage, tag, assigned, archived, region }),
    listTags(ctx),
    getAssignableMembers(ctx),
  ]);
  const baseParams = { ...(q ? { q } : {}), ...(stage ? { asama: stage } : {}), ...(tag ? { etiket: tag } : {}), ...(assigned ? { sorumlu: assigned } : {}), ...(archived ? { arsiv: '1' } : {}) };
  const filtered = Boolean(q || stage || tag || assigned || archived || region);
  const withoutRegion = customerListHref(baseParams, undefined, 1);
  const districtOptions = tax && region ? tax.districts.filter((d) => d.city_id === region.cityId) : [];
  const neighborhoodOptions = tax && region?.districtId ? tax.neighborhoods.filter((nb) => nb.district_id === region.districtId) : [];
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        description={t(archived ? 'arsivSayisi' : mode.available && !mode.seesAll ? 'kayitSayisiAtanan' : 'kayitSayisi', { n: total })}
        actions={
          ctx.can('leads.create') &&
          ctx.canUseFeature('crm.customers') && (
            <PanelSozluk moduller={MUSTERI_FORMU_MODULLERI}>
              <NewCustomerDialog />
            </PanelSozluk>
          )
        }
      />
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        <form action="/admin/musteriler" method="get" className="grid gap-2 border-b border-border p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="c-q" className="sr-only">
              {t('ara')}
            </label>
            <input id="c-q" name="q" type="search" defaultValue={q} placeholder={t('araOrnek')} maxLength={60} className={inputCls} />
          </div>
          <div className="flex flex-wrap gap-2">
            {mode.available && (
              <>
                <label className="min-w-[9.5rem] flex-1 md:flex-none">
                  <span className="sr-only">{t('yasamDongusu')}</span>
                  <Select name="asama" defaultValue={stage ?? ''} aria-label={t('yasamDongusu')}>
                    <option value="">{t('tumAsamalar')}</option>
                    {LIFECYCLE_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {tCrm(`musteriAsamasi.${s}`)}
                      </option>
                    ))}
                  </Select>
                </label>
                {tags.length > 0 && (
                  <label className="min-w-[9.5rem] flex-1 md:flex-none">
                    <span className="sr-only">{t('etiket')}</span>
                    <Select name="etiket" defaultValue={tag ?? ''} aria-label={t('etiket')}>
                      <option value="">{t('tumEtiketler')}</option>
                      {tags.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                <label className="min-w-[9.5rem] flex-1 md:flex-none">
                  <span className="sr-only">{t('sorumlu')}</span>
                  <Select name="sorumlu" defaultValue={assigned ?? ''} aria-label={t('sorumluDanisman')}>
                    <option value="">{t('tumSorumlular')}</option>
                    <option value="me">{t('banaAtanan')}</option>
                    {mode.seesAll && <option value="none">{t('atanmamis')}</option>}
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-[13px] font-medium">
                  <input type="checkbox" name="arsiv" value="1" defaultChecked={archived} className="size-4 accent-primary" />
                  {t('arsiv')}
                </label>
              </>
            )}
            <Button type="submit" variant="outline">
              {t('uygula')}
            </Button>
            {filtered && (
              <Button asChild variant="ghost">
                <Link href="/admin/musteriler">{t('temizle')}</Link>
              </Button>
            )}
          </div>
          {tax && (
            <fieldset className="grid min-w-0 gap-2 sm:grid-cols-3 md:col-span-2">
              <legend className="mb-1.5 text-[12.5px] font-semibold text-muted-foreground">{t('bolgeBaslik')}</legend>
              <label className="min-w-0">
                <span className="sr-only">{t('il')}</span>
                <Select name="il" defaultValue={region ? String(region.cityId) : ''} aria-label={t('il')}>
                  <option value="">{t('tumIller')}</option>
                  {tax.cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="min-w-0">
                <span className="sr-only">{t('ilce')}</span>
                <Select name="ilce" defaultValue={region?.districtId ? String(region.districtId) : ''} aria-label={t('ilce')} disabled={!region}>
                  <option value="">{t(region ? 'tumIlceler' : 'onceIl')}</option>
                  {districtOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="min-w-0">
                <span className="sr-only">{t('mahalle')}</span>
                <Select name="mahalle" defaultValue={region?.neighborhoodId ? String(region.neighborhoodId) : ''} aria-label={t('mahalle')} disabled={!region?.districtId}>
                  <option value="">{t(region?.districtId ? 'tumMahalleler' : 'onceIlce')}</option>
                  {neighborhoodOptions.map((nb) => (
                    <option key={nb.id} value={nb.id}>
                      {nb.name}
                    </option>
                  ))}
                </Select>
              </label>
            </fieldset>
          )}
        </form>
        {region && (
          <div className="flex flex-col gap-1.5 border-b border-border px-4 py-3 sm:px-5" data-testid="region-filter">
            <span className="inline-flex max-w-full items-center gap-1 self-start rounded-full border border-primary/30 bg-primary/10 py-1 pr-1 pl-3 text-[13px] font-semibold">
              <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 truncate">{t('bolgeSecili', { bolge: regionLabel(resolved) })}</span>
              {/* Görünür düğme 32 px; dokunma hedefi görünmez ::after ile her yönde 6 px genişler (44 × 44 px) */}
              <Link
                href={withoutRegion}
                aria-label={t('bolgeKaldir')}
                className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </Link>
            </span>
            <p className="text-[12.5px] text-muted-foreground">{t('bolgeAciklama')}</p>
          </div>
        )}
        {rows.length === 0 ? (
          <EmptyPanel
            icon={region ? MapPin : Users}
            title={t(regionUnavailable ? 'bolgeKapali' : region ? 'bolgeBos' : filtered ? 'suzgecBos' : 'bos')}
            description={t(regionUnavailable ? 'bolgeKapaliAciklama' : region ? 'bolgeBosAciklama' : filtered ? 'suzgecBosAciklama' : 'bosAciklama')}
          />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/musteriler/${c.id}`} className="flex flex-col gap-1.5 px-5 py-4 transition hover:bg-surface-muted/50 sm:flex-row sm:items-center sm:gap-5 sm:px-6">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold">{c.fullName}</span>
                      {c.stage && <Badge variant={LIFECYCLE_TONES[c.stage]}>{tCrm(`musteriAsamasi.${c.stage}`)}</Badge>}
                      {c.anonymized && <Badge variant="warning">{t('anonim')}</Badge>}
                    </span>
                    <span className="numeric block truncate text-[13px] text-muted-foreground">{[c.phone ? formatPhoneDisplay(c.phone) : null, c.email].filter(Boolean).join(' · ')}</span>
                    {c.tags.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {c.tags.slice(0, 4).map((t) => (
                          <span key={t.id} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">
                            {t.name}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
                    <span>{t('talepSayisi', { n: c.leads })}</span>
                    {mode.available && mode.seesAll && <span>{c.assignedTo ? (memberName.get(c.assignedTo) ?? t('ekipUyesi')) : t('havuz')}</span>}
                    {c.source && <span>{tCrm(`talepKaynagi.${c.source}`)}</span>}
                    <span>{formatDate(c.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pagination page={page} pageCount={pageCount} hrefFor={(n) => customerListHref(baseParams, region, n)} />
    </>
  );
}

function CrmUpsell() {
  const t = getT(MUSTERILER);
  return (
    <>
      <AdminPageHeader title={t('baslik')} />
      <EmptyPanel icon={Users} title={t('crmYok')} description={t('crmYokAciklama')} />
    </>
  );
}
