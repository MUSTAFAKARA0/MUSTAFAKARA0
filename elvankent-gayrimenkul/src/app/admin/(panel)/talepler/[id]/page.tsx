import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { notFound } from 'next/navigation';
import { CalendarClock, Mail, Phone, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { ActionButton, AutoSaveSelect } from '@/components/panel/action-controls';
import { ActivityComposer, FollowUpControl, NewAppointmentDialog } from '@/components/admin/crm/lead-controls';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, Panel, ToneStatus } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { setLeadDeleted, updateLead } from '@/app/actions/admin-crm';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi, trCevirici } from '@/i18n/cekirdek';
import { TALEP_MODULLERI } from '@/i18n/panel-moduller';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { ASAMA } from '@/i18n/tr/panel/asama';
import { ATAMA } from '@/i18n/tr/panel/atama';
import { TALEPLER } from '@/i18n/tr/panel/talepler';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { vurgula } from '@/i18n/vurgula';
import { asamaAdi } from '@/lib/asama-adi';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { leadDetailRows } from '@/lib/lead-details';
import { one } from '@/lib/utils';
import { getLeadDetail, getMembers, getPickerOptions } from '@/modules/crm/admin-queries';
import { getCrmMode } from '@/modules/crm/customers';
import { canMoveStages, getLeadStageHistory, getStages } from '@/modules/crm/pipeline';
import { DealForm, LeadStageControl } from '@/components/admin/crm/lead-stage';
import { claimLead } from '@/app/actions/admin-customers';
import { LeadCriteria } from '@/components/admin/crm/lead-criteria';
import { canReadCriteria, canWriteCriteria, getCriteriaTaxonomy, getLeadCriteria } from '@/modules/crm/criteria';
import { CRITERIA_CURRENCIES, EMPTY_CRITERIA, formatMoney, rangeText, type CriteriaInput } from '@/modules/crm/criteria-schema';
import { APPOINTMENT_STATUS_TONES, LEAD_STATUS_TONES, LEAD_STATUSES, isLostReason, isPriority } from '@/modules/crm/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { NewTaskButton } from '@/components/admin/crm/new-task-button';
import { TaskList } from '@/components/admin/crm/task-list';
import { canReadTasks, getTaskAccess, listTasks } from '@/modules/crm/tasks';
import { assignmentText, readAssignment } from '@/modules/crm/assignment';

export const generateMetadata = panelBasligi(TALEPLER, 'talep');

export default async function LeadDetailPage({ params }: PageProps<'/admin/talepler/[id]'>) {
  const ctx = await requirePagePermission('leads.read');
  const t = getT(TALEPLER);
  const [tCrm, tKriter] = [getT(CRM), getT(KRITER)];
  const { formatDate, formatDateTime, formatListingPrice, formatNumber, formatPhoneDisplay, formatRelativeDate } = getFormat();
  const durumlar = etiketHaritasi(CRM, 'talepDurumu', tCrm);
  const kaynaklar = etiketHaritasi(CRM, 'talepKaynagi', tCrm);
  const kayipNedenleri = etiketHaritasi(CRM, 'kayipNedeni', tCrm);
  const { id } = await params;
  const [detail, members, mode] = await Promise.all([getLeadDetail(ctx, id), getMembers(ctx), getCrmMode(ctx)]);
  if (!detail) notFound();
  const { lead, activities, appointments, otherLeads } = detail;
  // P2-B: satış aşaması (SP uygulanmamışsa bölüm gösterilmez)
  const pipeline = await getStages(ctx);
  const [dealRes, history] = pipeline.available
    ? await Promise.all([
        ctx.supabase.from('leads').select('stage_id, version, outcome, lost_reason, lost_note, expected_value, priority').eq('id', lead.id).maybeSingle(),
        getLeadStageHistory(ctx, lead.id),
      ])
    : [{ data: null }, []];
  const deal = dealRes.data as {
    stage_id: string | null;
    version: number;
    outcome: string | null;
    lost_reason: string | null;
    lost_note: string | null;
    expected_value: number | null;
    priority: string;
  } | null;
  const stages = pipeline.stages.map((s) => ({ id: s.id, name: asamaAdi(s, getT(ASAMA)), kind: s.kind }));
  const stageLabel = (id: string | null) => stages.find((s) => s.id === id)?.name ?? (id ? t('arsivlenmisAsama') : '—');
  const customer = lead.customer;
  const canUpdate = ctx.can('leads.update') && !lead.deleted_at;
  // P2-A: 'own'/'own_pool' ofisinde danışman atamayı değiştiremez (veritabanı da reddeder); havuzdaki talebi üstlenir
  const canClaim = canUpdate && mode.available && mode.scope === 'own_pool' && !lead.assigned_to;
  const canAppointments = ctx.hasFeature('crm.appointments') && ctx.can('appointments.manage');
  const picker = canAppointments ? await getPickerOptions(ctx) : { customers: [], properties: [] };
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  // P2-D · arama kriterleri: bu talepten oluşturulanlar + kullanıcı onaylı dönüştürme (serbest metin otomatik çevrilmez)
  const showCriteria = canReadCriteria(ctx) && Boolean(customer);
  const [leadCriteria, criteriaTax] = showCriteria ? await Promise.all([getLeadCriteria(ctx, lead.id), getCriteriaTaxonomy()]) : [null, null];
  // P2-C1 · bu talebin açık görevleri
  const [taskAccess, leadTasks] = canReadTasks(ctx) ? await Promise.all([getTaskAccess(ctx), listTasks(ctx, { leadId: lead.id, status: 'open', limit: 50 })]) : [null, null];
  const criteriaInitial: CriteriaInput = {
    ...EMPTY_CRITERIA,
    listing_type: lead.intent === 'rent' || lead.intent === 'let' ? 'rent' : 'sale',
    budget_min: lead.budget_min === null ? null : Number(lead.budget_min),
    budget_max: lead.budget_max === null ? null : Number(lead.budget_max),
    currency: (CRITERIA_CURRENCIES as readonly string[]).includes(String(lead.currency)) ? (lead.currency as CriteriaInput['currency']) : 'TRY',
  };
  const criteriaReference = [
    lead.budget_min !== null || lead.budget_max !== null ? { label: t('butce'), value: rangeText(lead.budget_min, lead.budget_max, false, (v) => formatMoney(v, String(lead.currency ?? 'TRY'), t.locale) ?? '—', tKriter) } : null,
    lead.desired_location ? { label: t('istenenKonum'), value: String(lead.desired_location) } : null,
    lead.message ? { label: t('mesaj'), value: String(lead.message).slice(0, 300) } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);
  const tel = telHref(customer?.phone);
  // İleti müşteriye gider: danışmanın panel dili değil, müşterinin dili belirler (İngilizce yalnız İngilizce sayfadan gelen talepte)
  const ziyaretciDili = (lead.details as { locale?: unknown } | null)?.locale;
  const tIleti = ziyaretciDili === 'en' ? t : trCevirici(TALEPLER);
  const whatsapp = whatsappHref(customer?.phone, tIleti('whatsappIletisi', { ad: customer?.full_name?.split(' ')[0] ?? '', ofis: ctx.org.name }));
  const details = leadDetailRows(lead.details, getT);

  return (
    <>
      <AdminPageHeader
        back={{ href: '/admin/talepler', label: t('baslik') }}
        title={customer?.full_name ?? t('talep')}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ToneStatus tone={LEAD_STATUS_TONES[lead.status]}>{durumlar[lead.status]}</ToneStatus>
            {kaynaklar[lead.source]} · {formatDateTime(lead.created_at)}
            {lead.deleted_at && <Badge variant="danger">{t('silindi')}</Badge>}
          </span>
        }
        actions={
          <>
            {tel && (
              <Button asChild variant="outline" size="sm">
                <a href={tel}>
                  <Phone /> {t('ara')}
                </a>
              </Button>
            )}
            {whatsapp && (
              <Button asChild variant="whatsapp" size="sm">
                <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="size-4" /> WhatsApp
                </a>
              </Button>
            )}
            {customer?.email && (
              <Button asChild variant="outline" size="sm">
                <a href={`mailto:${customer.email}`}>
                  <Mail /> {t('eposta')}
                </a>
              </Button>
            )}
          </>
        }
      />

      <PanelSozluk moduller={TALEP_MODULLERI}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Panel title={t('talep')}>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {lead.intent && (
                <div>
                  <dt className="text-[12.5px] font-semibold text-muted-foreground">{t('talepTuru')}</dt>
                  <dd className="mt-0.5 text-[14.5px]">{etiketHaritasi(CRM, 'talepAmaci', tCrm)[lead.intent]}</dd>
                </div>
              )}
              {(lead.budget_min || lead.budget_max) && (
                <div>
                  <dt className="text-[12.5px] font-semibold text-muted-foreground">{t('butce')}</dt>
                  <dd className="numeric mt-0.5 text-[14.5px]">
                    {[lead.budget_min, lead.budget_max].map((v) => (v ? t('tutar', { tutar: formatNumber(v) }) : '—')).join(' – ')}
                  </dd>
                </div>
              )}
              {lead.desired_location && (
                <div>
                  <dt className="text-[12.5px] font-semibold text-muted-foreground">{t('istenenBolge')}</dt>
                  <dd className="mt-0.5 text-[14.5px]">{lead.desired_location}</dd>
                </div>
              )}
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[12.5px] font-semibold text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 text-[14.5px]">{value}</dd>
                </div>
              ))}
            </dl>
            {lead.message && (
              <blockquote className="mt-5 rounded-xl bg-surface-muted p-4 text-[14.5px] leading-relaxed whitespace-pre-line text-foreground/90">{lead.message}</blockquote>
            )}
            {lead.property && (
              <Link
                href={`/admin/ilanlar/${lead.property.id}`}
                className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-border p-4 transition hover:border-border-strong"
              >
                <span className="min-w-0">
                  <span className="numeric block text-[12.5px] font-semibold text-muted-foreground">{lead.property.reference_no}</span>
                  <span className="block truncate text-[14.5px] font-semibold">{lead.property.title}</span>
                </span>
                <span className="numeric shrink-0 text-[14px] font-semibold">
                  {formatListingPrice(lead.property.price, lead.property.currency as 'TRY', lead.property.listing_type)}
                </span>
              </Link>
            )}
          </Panel>

          <Panel title={t('gecmis')} description={t('gecmisAciklama')}>
            {canUpdate && (
              <div className="mb-6">
                <ActivityComposer leadId={lead.id} />
              </div>
            )}
            {activities.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('gecmisBos')}</p>
            ) : (
              <ol className="space-y-4 border-l border-border pl-5">
                {activities.map((a) => (
                  <li key={a.id} className="relative">
                    <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-surface bg-primary" aria-hidden />
                    <p className="text-[13px] text-muted-foreground">
                      <span className="font-semibold text-foreground">{etiketHaritasi(CRM, 'etkinlik', tCrm)[a.kind]}</span> ·{' '}
                      {a.created_by ? (memberName.get(a.created_by) ?? t('ekipUyesi')) : t('sistem')} · {formatDateTime(a.created_at)}
                    </p>
                    {readAssignment(a.kind, a.metadata) ? (
                      <p className="mt-0.5 text-[14px]">{assignmentText(readAssignment(a.kind, a.metadata)!, (id) => memberName.get(id), getT(ATAMA))}</p>
                    ) : a.kind === 'status_change' && a.metadata ? (
                      <p className="mt-0.5 text-[14px]">
                        {durumlar[a.metadata.from as keyof typeof durumlar] ?? String(a.metadata.from)} →{' '}
                        <strong>{durumlar[a.metadata.to as keyof typeof durumlar] ?? String(a.metadata.to)}</strong>
                      </p>
                    ) : (
                      a.body && <p className="mt-0.5 text-[14px] leading-relaxed whitespace-pre-line">{a.body}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          {pipeline.available && deal && (
            <Panel title={t('satis')}>
              <div className="space-y-5">
                <LeadStageControl
                  key={`${deal.stage_id ?? 'yok'}-${deal.version}`}
                  leadId={lead.id}
                  version={deal.version}
                  stageId={deal.stage_id}
                  stages={stages}
                  customerName={customer?.full_name ?? t('talep')}
                  disabled={!canUpdate || !canMoveStages(ctx)}
                />
                {deal.outcome === 'lost' && isLostReason(deal.lost_reason) && (
                  <p className="rounded-xl bg-danger-soft/60 px-3 py-2 text-[13px]">
                    {vurgula(t('kayipNedeni', { neden: kayipNedenleri[deal.lost_reason] }), kayipNedenleri[deal.lost_reason], <strong>{kayipNedenleri[deal.lost_reason]}</strong>)}
                    {deal.lost_note ? ` — ${deal.lost_note}` : ''}
                  </p>
                )}
                <DealForm
                  leadId={lead.id}
                  expectedValue={deal.expected_value === null ? null : Number(deal.expected_value)}
                  priority={isPriority(deal.priority) ? deal.priority : 'normal'}
                  disabled={!canUpdate}
                />
                {history.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-bold">{t('asamaGecmisi')}</h3>
                    <ol className="space-y-2 border-l-2 border-border pl-4">
                      {history.map((h) => (
                        <li key={h.id} className="text-[13px]">
                          <span className="font-semibold">{stageLabel(h.toStageId)}</span>
                          <span className="text-muted-foreground">
                            {h.fromStageId ? ` ← ${stageLabel(h.fromStageId)}` : ''} · {formatDateTime(h.at)}
                            {h.changedBy ? ` · ${memberName.get(h.changedBy) ?? t('ekipUyesi')}` : ''}
                            {h.lostReason ? ` · ${kayipNedenleri[h.lostReason]}` : ''}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </Panel>
          )}
          {showCriteria && leadCriteria?.available && criteriaTax && customer && (
            <Panel title={t('kriterler')}>
              <LeadCriteria
                leadId={lead.id}
                customerId={customer.id}
                items={leadCriteria.items.map((c) => ({
                  id: c.id,
                  title: c.title,
                  status: c.status,
                  summary: `${c.listingType === 'sale' ? t('satilik') : t('kiralik')} · ${c.category ? etiketHaritasi(KRITER, 'kategori', tKriter)[c.category] : t('turBelirtilmedi')} · ${rangeText(c.budgetMin, c.budgetMax, c.budgetAny, (v) => formatMoney(v, c.currency, t.locale) ?? '—', tKriter)}`,
                }))}
                initial={criteriaInitial}
                reference={criteriaReference}
                taxonomy={criteriaTax.client}
                canCreate={canUpdate && canWriteCriteria(ctx) && ctx.can('leads.create')}
              />
            </Panel>
          )}
          {taskAccess && leadTasks?.available && (
            <Panel
              title={t('gorevler')}
              actions={
                <NewTaskButton
                  size="sm"
                  variant="outline"
                  label={t('gorevEkle')}
                  perms={{ ...taskAccess, write: taskAccess.write && !lead.deleted_at, currentUserId: ctx.user.id }}
                  preset={{ leadId: lead.id, leadLabel: customer?.full_name ?? t('buTalep'), customerId: customer?.id ?? null, customerName: customer?.full_name ?? null }}
                />
              }
            >
              <TaskList
                tasks={leadTasks.tasks}
                perms={{ ...taskAccess, currentUserId: ctx.user.id }}
                showLinks={false}
                emptyText={t('gorevYok')}
                ariaLabel={t('talebinGorevleri')}
              />
            </Panel>
          )}
          <Panel title={t('takip')}>
            <div className="space-y-4">
              <AutoSaveSelect
                key={lead.status}
                label={t('durum')}
                value={lead.status}
                options={LEAD_STATUSES.map((s) => ({
                  value: s,
                  label: durumlar[s],
                }))}
                onSave={async (v) => {
                  'use server';
                  return updateLead(lead.id, {
                    status: v as (typeof LEAD_STATUSES)[number],
                  });
                }}
                disabled={!canUpdate}
              />
              {mode.canAssign ? (
                <div>
                  <AutoSaveSelect
                    label={t('sorumlu')}
                    value={lead.assigned_to}
                    options={members.map((m) => ({ value: m.id, label: m.name }))}
                    allowEmpty
                    emptyLabel={mode.scope === 'own_pool' ? t('ortakHavuz') : t('atanmadi')}
                    onSave={async (v) => {
                      'use server';
                      return updateLead(lead.id, { assigned_to: v }, { expectedAssignee: lead.assigned_to });
                    }}
                    disabled={!canUpdate}
                  />
                  {/* KT-17: talep ve müşteri sorumlusu ayrıdır; müşteri devrinde yalnız ESKİ sorumludaki açık talepler taşınır (crm_assign_customer) */}
                  <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">
                    {t('devirNotu')}
                  </p>
                </div>
              ) : (
                <div>
                  <span className="mb-1.5 block text-[12.5px] font-semibold text-muted-foreground">{t('sorumlu')}</span>
                  <p className="text-[14px] font-medium">{lead.assigned_to ? (memberName.get(lead.assigned_to) ?? t('ekipUyesi')) : t('ortakHavuz')}</p>
                </div>
              )}
              {canClaim && (
                <ActionButton
                  variant="primary"
                  className="w-full"
                  action={async () => {
                    'use server';
                    return claimLead(lead.id);
                  }}
                >
                  {t('ustlen')}
                </ActionButton>
              )}
              <FollowUpControl leadId={lead.id} value={lead.next_follow_up_at} disabled={!canUpdate} />
              {lead.closed_at && <p className="text-[12.5px] text-muted-foreground">{t('kapanis', { tarih: formatDateTime(lead.closed_at) })}</p>}
            </div>
          </Panel>

          <Panel
            title={t('musteri')}
            actions={
              ctx.hasFeature('crm.appointments') &&
              customer && (
                <Link href={`/admin/musteriler/${customer.id}`} className="text-[13px] font-semibold text-primary-ink hover:underline">
                  {t('profil')}
                </Link>
              )
            }
          >
            {customer && (
              <dl className="space-y-3 text-[14px]">
                {customer.phone && (
                  <div>
                    <dt className="text-[12.5px] font-semibold text-muted-foreground">{t('telefon')}</dt>
                    <dd className="numeric">{formatPhoneDisplay(customer.phone)}</dd>
                  </div>
                )}
                {customer.email && (
                  <div>
                    <dt className="text-[12.5px] font-semibold text-muted-foreground">{t('eposta')}</dt>
                    <dd className="break-all">{customer.email}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-[12.5px] font-semibold text-muted-foreground">{t('kayit')}</dt>
                  <dd>{formatDate(customer.created_at)}</dd>
                </div>
              </dl>
            )}
            {customer?.kvkk_consent_at && (
              <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-success">
                <ShieldCheck className="size-4" aria-hidden /> {t('kvkkOnayi', { tarih: formatDate(customer.kvkk_consent_at) })}
              </p>
            )}
            {otherLeads.length > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="text-[12.5px] font-semibold text-muted-foreground">{t('digerTalepler')}</p>
                <ul className="mt-2 space-y-1.5">
                  {otherLeads.map((o) => (
                    <li key={o.id}>
                      <Link href={`/admin/talepler/${o.id}`} className="flex items-center justify-between gap-2 text-[13.5px] hover:underline">
                        <span>
                          {kaynaklar[o.source]} · {formatRelativeDate(o.created_at)}
                        </span>
                        <ToneStatus tone={LEAD_STATUS_TONES[o.status]}>{durumlar[o.status]}</ToneStatus>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          {ctx.hasFeature('crm.appointments') && ctx.can('appointments.read') && (
            <Panel
              title={t('randevular')}
              actions={
                canAppointments &&
                canUpdate &&
                customer && (
                  <NewAppointmentDialog
                    customers={picker.customers}
                    properties={picker.properties}
                    members={members}
                    defaults={{
                      customerId: customer.id,
                      propertyId: lead.property?.id ?? null,
                      leadId: lead.id,
                    }}
                    triggerLabel={t('ekle')}
                  />
                )
              }
            >
              {appointments.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('randevuYok')}</p>
              ) : (
                <ul className="space-y-3">
                  {appointments.map((a) => (
                    <li key={a.id} className="flex items-start gap-3 text-[13.5px]">
                      <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="numeric block font-semibold">{formatDateTime(a.scheduled_at)}</span>
                        <span className="block truncate text-muted-foreground">{one(a.property)?.title ?? t('genelGorusme')}</span>
                      </span>
                      <Badge variant={APPOINTMENT_STATUS_TONES[a.status]}>{etiketHaritasi(CRM, 'randevuDurumu', tCrm)[a.status]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {ctx.can('leads.delete') && (
            <div className="flex justify-end">
              {lead.deleted_at ? (
                <ActionButton
                  action={async () => {
                    'use server';
                    return setLeadDeleted(lead.id, false);
                  }}
                >
                  <Undo2 /> {t('geriYukle')}
                </ActionButton>
              ) : (
                <ActionButton
                  variant="danger-ghost"
                  redirectTo="/admin/talepler"
                  confirm={{
                    title: t('silBaslik'),
                    description: t('silAciklama'),
                    confirmLabel: t('sil'),
                  }}
                  action={async () => {
                    'use server';
                    return setLeadDeleted(lead.id, true);
                  }}
                >
                  <Trash2 /> {t('talebiSil')}
                </ActionButton>
              )}
            </div>
          )}
        </div>
      </div>
      </PanelSozluk>
    </>
  );
}
