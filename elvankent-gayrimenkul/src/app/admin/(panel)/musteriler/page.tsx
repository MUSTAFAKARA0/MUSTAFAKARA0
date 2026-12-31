import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { MapPin, Search, Users, X } from 'lucide-react';
import { CustomerRow } from '@/components/admin/crm/customer-row';
import { NewCustomerDialog } from '@/components/admin/crm/customer-form';
import { CustomerRegionFields } from '@/components/admin/region-filter-fields';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { canReadCriteria, getCriteriaTaxonomy } from '@/modules/crm/criteria';
import { getAssignableMembers, getCrmMode, listCustomersV2, listTags } from '@/modules/crm/customers';
import { customerListHref, parseRegionParams, regionFromSearchParams, regionLabel } from '@/modules/crm/region-filter';
import { LIFECYCLE_LABELS, LIFECYCLE_STAGES, isLifecycleStage } from '@/modules/crm/constants';
import { placeLabel } from '@/modules/properties/location-search';
import { neighborhoodsOfDistrict } from '@/modules/properties/taxonomy';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Müşteriler' };

const inputCls =
  'h-11 w-full rounded-xl border border-field bg-surface pr-3 pl-10 text-base sm:text-sm focus:border-primary-ink focus:outline-2 focus:outline-offset-0 focus:outline-primary-ink';

export default async function CustomersPage({ searchParams }: PageProps<'/admin/musteriler'>) {
  const ctx = await requirePagePermission('leads.read');
  if (!ctx.hasFeature('crm.customers')) return <CrmUpsell />;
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
  // Yalnız seçili ilçenin mahalleleri okunur (hem doğrulama hem seçim listesi)
  const wantedDistrict = tax ? parseRegionParams({ il: sp.il, ilce: sp.ilce })?.districtId : undefined;
  const neighborhoods = wantedDistrict ? await neighborhoodsOfDistrict(wantedDistrict) : [];
  const resolved = regionFromSearchParams(sp, regionEnabled, tax && { ...tax, neighborhoods: neighborhoods.map((n) => ({ ...n, name: placeLabel(n) })) });
  const region = resolved.region;
  const [{ rows, total, pageCount, regionUnavailable }, tags, members] = await Promise.all([
    listCustomersV2(ctx, { q, page, stage, tag, assigned, archived, region }),
    listTags(ctx),
    getAssignableMembers(ctx),
  ]);
  const baseParams = { ...(q ? { q } : {}), ...(stage ? { asama: stage } : {}), ...(tag ? { etiket: tag } : {}), ...(assigned ? { sorumlu: assigned } : {}), ...(archived ? { arsiv: '1' } : {}) };
  const filtered = Boolean(q || stage || tag || assigned || archived || region);
  const withoutRegion = customerListHref(baseParams, undefined, 1);
  const withRegion = customerListHref(baseParams, region, 1);
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  return (
    <>
      <AdminPageHeader
        title="Müşteriler"
        description={archived ? `${total} arşivlenmiş müşteri` : `${total} müşteri kaydı${mode.available && !mode.seesAll ? ' · size atanmış olanlar' : ''}`}
        actions={ctx.can('leads.create') && ctx.canUseFeature('crm.customers') && <NewCustomerDialog />}
      />
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        <form action="/admin/musteriler" method="get" className="grid gap-2 border-b border-border p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="c-q" className="sr-only">
              Müşteri ara
            </label>
            <input id="c-q" name="q" type="search" defaultValue={q} placeholder="Ad, telefon veya e-posta" maxLength={60} className={inputCls} />
          </div>
          <div className="flex flex-wrap gap-2">
            {mode.available && (
              <>
                <label className="min-w-[9.5rem] flex-1 md:flex-none">
                  <span className="sr-only">Yaşam döngüsü</span>
                  <Select name="asama" defaultValue={stage ?? ''} aria-label="Yaşam döngüsü">
                    <option value="">Tüm aşamalar</option>
                    {LIFECYCLE_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {LIFECYCLE_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </label>
                {tags.length > 0 && (
                  <label className="min-w-[9.5rem] flex-1 md:flex-none">
                    <span className="sr-only">Etiket</span>
                    <Select name="etiket" defaultValue={tag ?? ''} aria-label="Etiket">
                      <option value="">Tüm etiketler</option>
                      {tags.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                <label className="min-w-[9.5rem] flex-1 md:flex-none">
                  <span className="sr-only">Sorumlu</span>
                  <Select name="sorumlu" defaultValue={assigned ?? ''} aria-label="Sorumlu danışman">
                    <option value="">Tüm sorumlular</option>
                    <option value="me">Bana atananlar</option>
                    {mode.seesAll && <option value="none">Atanmamış (havuz)</option>}
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-[13px] font-medium">
                  <input type="checkbox" name="arsiv" value="1" defaultChecked={archived} className="size-4 accent-primary" />
                  Arşiv
                </label>
              </>
            )}
            <Button type="submit" variant="outline">
              Uygula
            </Button>
            {filtered && (
              <Button asChild variant="ghost">
                <Link href="/admin/musteriler">Temizle</Link>
              </Button>
            )}
          </div>
          {tax && (
            <fieldset className="grid min-w-0 gap-2 sm:grid-cols-3 md:col-span-2">
              <legend className="mb-1.5 text-[12.5px] font-semibold text-muted-foreground">Bölge · etkin arama kriterine göre</legend>
              <CustomerRegionFields
                // Süzgeç değişince (çipten kaldırma, geri) seçimler adresle aynı olsun
                key={withRegion}
                cities={tax.cities.map((c) => ({ id: c.id, name: c.name }))}
                districts={tax.districts.map((d) => ({ id: d.id, city_id: d.city_id, name: d.name }))}
                cityId={region?.cityId ?? null}
                districtId={region?.districtId ?? null}
                neighborhoodId={region?.neighborhoodId ?? null}
                neighborhoods={region?.districtId ? neighborhoods : []}
              />
            </fieldset>
          )}
        </form>
        {region && (
          <div className="flex flex-col gap-1.5 border-b border-border px-4 py-3 sm:px-5" data-testid="region-filter">
            <span className="inline-flex max-w-full items-center gap-1 self-start rounded-full border border-primary/30 bg-primary/10 py-1 pr-1 pl-3 text-[13px] font-semibold">
              <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 truncate">Bölge: {regionLabel(resolved)}</span>
              {/* Görünür düğme 32 px; dokunma hedefi görünmez ::after ile her yönde 6 px genişler (44 × 44 px) */}
              <Link
                href={withoutRegion}
                aria-label="Bölge filtresini kaldır"
                className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </Link>
            </span>
            <p className="text-[12.5px] text-muted-foreground">Bu bölgeyi etkin bir arama kriterinde seçmiş müşteriler. “Konum fark etmez” kriterleri dahil değildir.</p>
          </div>
        )}
        {rows.length === 0 ? (
          <EmptyPanel
            icon={region ? MapPin : Users}
            title={regionUnavailable ? 'Bölge filtresi kullanılamıyor' : region ? 'Bu bölgede müşteri yok' : filtered ? 'Eşleşen müşteri yok' : 'Henüz müşteri yok'}
            description={
              regionUnavailable
                ? 'Arama kriterleri bu ortamda henüz etkin değil. Bölge filtresini kaldırıp tekrar deneyin.'
                : region
                  ? 'Seçilen bölgede etkin arama kriteri olan müşteri bulunamadı. Filtreyi genişletin ya da kaldırın.'
                  : filtered
                    ? 'Filtreleri değiştirip tekrar deneyin.'
                    : 'Sitedeki formlardan gelen talepler müşteri kaydını otomatik oluşturur.'
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((c) => (
              <CustomerRow key={c.id} c={c} owner={mode.available && mode.seesAll ? (c.assignedTo ? (memberName.get(c.assignedTo) ?? 'Ekip üyesi') : 'Havuz') : null} />
            ))}
          </ul>
        )}
      </div>
      <Pagination page={page} pageCount={pageCount} hrefFor={(n) => customerListHref(baseParams, region, n)} />
    </>
  );
}

function CrmUpsell() {
  return (
    <>
      <AdminPageHeader title="Müşteriler" />
      <EmptyPanel icon={Users} title="CRM planınızda bulunmuyor" description="Müşteri kartları, randevular ve sunumlar için planınızı yükseltin. Talepler bölümü tüm planlarda kullanılabilir." />
    </>
  );
}
