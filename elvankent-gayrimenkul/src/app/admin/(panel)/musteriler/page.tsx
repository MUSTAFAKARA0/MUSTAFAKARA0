import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { Search, Users } from 'lucide-react';
import { NewCustomerDialog } from '@/components/admin/crm/customer-form';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { formatDate, formatPhoneDisplay } from '@/lib/format';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { getAssignableMembers, getCrmMode, listCustomersV2, listTags } from '@/modules/crm/customers';
import { LEAD_SOURCE_LABELS, LIFECYCLE_LABELS, LIFECYCLE_STAGES, LIFECYCLE_TONES, isLifecycleStage } from '@/modules/crm/constants';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Müşteriler' };

const inputCls =
  'h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-10 text-base sm:text-sm focus:border-primary focus:ring-4 focus:ring-primary/12 focus:outline-none';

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
  const [{ rows, total, pageCount }, tags, members] = await Promise.all([
    listCustomersV2(ctx, { q, page, stage, tag, assigned, archived }),
    listTags(ctx),
    getAssignableMembers(ctx),
  ]);
  const params = { ...(q ? { q } : {}), ...(stage ? { asama: stage } : {}), ...(tag ? { etiket: tag } : {}), ...(assigned ? { sorumlu: assigned } : {}), ...(archived ? { arsiv: '1' } : {}) };
  const filtered = Boolean(q || stage || tag || assigned || archived);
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
        </form>
        {rows.length === 0 ? (
          <EmptyPanel
            icon={Users}
            title={filtered ? 'Eşleşen müşteri yok' : 'Henüz müşteriniz yok'}
            description={
              filtered
                ? 'Filtreleri değiştirip tekrar deneyin.'
                : 'İlk müşterinizi ekleyin; sitenizdeki formlardan gelen talepler de müşteri kaydını kendiliğinden oluşturur.'
            }
          />
        ) : (
          <ul className="pn-rows divide-y divide-border" aria-label="Müşteriler">
            {rows.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/admin/musteriler/${c.id}`}
                  className="pn-row grid gap-3 px-5 py-4 transition hover:bg-surface-muted/50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:px-6"
                >
                  <span className="flex min-w-0 items-center gap-3.5">
                    <span className="pn-avatar" aria-hidden>
                      {initials(c.fullName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold text-foreground">{c.fullName}</span>
                        {c.stage && <Badge variant={LIFECYCLE_TONES[c.stage]}>{LIFECYCLE_LABELS[c.stage]}</Badge>}
                        {c.anonymized && <Badge variant="warning">Anonim</Badge>}
                      </span>
                      <span className="numeric mt-0.5 block truncate text-[13px] text-muted-foreground">{[c.phone ? formatPhoneDisplay(c.phone) : null, c.email].filter(Boolean).join(' · ') || 'İletişim bilgisi yok'}</span>
                      {c.tags.length > 0 && (
                        <span className="mt-1.5 flex flex-wrap gap-1">
                          {c.tags.slice(0, 4).map((t) => (
                            <span key={t.id} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">
                              {t.name}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </span>
                  <dl className="pn-facts grid grid-cols-2 gap-x-5 gap-y-2 pl-[3.375rem] text-[12.5px] sm:flex sm:pl-0">
                    <div>
                      <dt>Talep</dt>
                      <dd className="numeric">{c.leads}</dd>
                    </div>
                    {mode.available && mode.seesAll && (
                      <div>
                        <dt>Sorumlu</dt>
                        <dd>{c.assignedTo ? (memberName.get(c.assignedTo) ?? 'Ekip üyesi') : 'Havuz'}</dd>
                      </div>
                    )}
                    {c.source && (
                      <div>
                        <dt>Kaynak</dt>
                        <dd>{LEAD_SOURCE_LABELS[c.source]}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Eklendi</dt>
                      <dd className="numeric">{formatDate(c.createdAt)}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pagination page={page} pageCount={pageCount} hrefFor={(n) => `/admin/musteriler?${new URLSearchParams({ ...params, ...(n > 1 ? { sayfa: String(n) } : {}) })}`} />
    </>
  );
}

/** Ad soyadın baş harfleri (Türkçe büyük harf); avatar için */
function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toLocaleUpperCase('tr-TR'))
      .join('') || '?'
  );
}

function CrmUpsell() {
  return (
    <>
      <AdminPageHeader title="Müşteriler" />
      <EmptyPanel icon={Users} title="CRM planınızda bulunmuyor" description="Müşteri kartları, randevular ve seçkiler için planınızı yükseltin. Talepler bölümü tüm planlarda kullanılabilir." />
    </>
  );
}
