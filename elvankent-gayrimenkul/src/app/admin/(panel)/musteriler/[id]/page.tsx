import { getT } from '#i18n';
import { trCevirici } from '@/i18n/cekirdek';
import { ESLESME_MODULLERI, GOREV_MODULLERI, KRITER_MODULLERI, MUSTERI_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { MUSTERI_KARTI } from '@/i18n/tr/panel/musteri-karti';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import Link from '@/components/common/intent-link';
import { notFound } from 'next/navigation';
import { Archive, ArchiveRestore, Download, EyeOff, Mail, Phone, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { ActionButton, AutoSaveSelect } from '@/components/panel/action-controls';
import { CustomerEditForm } from '@/components/admin/crm/customer-form';
import { CustomerContacts, CustomerProfileForm, CustomerTags, DuplicateMerge, PurgeCustomerDialog } from '@/components/admin/crm/customer-profile';
import { CustomerTimeline } from '@/components/admin/crm/customer-timeline';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, Panel, ToneStatus } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { setCustomerDeleted } from '@/app/actions/admin-crm';
import { anonymizeCustomer, assignCustomer, setCustomerArchived } from '@/app/actions/admin-customers';
import { CriteriaMatchList, MatchUnavailable } from '@/components/admin/crm/match-results';
import { getCriteriaMatches } from '@/modules/crm/match';
import { getMatchMarks } from '@/modules/crm/match-events';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { getFormat } from '@/hooks/use-format';
import { cn, firstParam, one } from '@/lib/utils';
import { getAssignableMembers, getCustomerProfile, listTags } from '@/modules/crm/customers';
import { getMembers } from '@/modules/crm/admin-queries';
import { getCustomerTimeline } from '@/modules/crm/pipeline';
import { CriteriaList, type CriteriaView } from '@/components/admin/crm/criteria-list';
import { canReadCriteria, canWriteCriteria, getCriteriaHistory, getCriteriaTaxonomy, getCustomerCriteria } from '@/modules/crm/criteria';
import {
  APPOINTMENT_STATUS_TONES,
  LEAD_STATUS_TONES,
  LIFECYCLE_TONES,
  type LeadIntent,
  type LeadSource,
  type LeadStatus,
} from '@/modules/crm/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { NewTaskButton } from '@/components/admin/crm/new-task-button';
import { TaskList, type TaskListPermissions } from '@/components/admin/crm/task-list';
import { canReadTasks, getTaskAccess, listTasks, type TaskView } from '@/modules/crm/tasks';

export const generateMetadata = panelBasligi(MUSTERI_KARTI, 'sayfa');

/**
 * Müşteri detayı (P2-A + P2-B + P2-D). Sekmeler: Özet · Talepler · Arama kriterleri · Zaman çizelgesi · Profil · Yönetim. Sekme URL'de (?sekme=) tutulur:
 * paylaşılabilir, geri tuşu çalışır, sunucu yalnız açık sekmenin verisini çizer. Kayıt silme ve kişisel veri işlemleri ayrı
 * "Yönetim" sekmesindedir. Mobilde sık işlemler (ara, WhatsApp, e-posta) altta sabit çubuktadır.
 */
const TABS = ['ozet', 'talepler', 'kriterler', 'gorevler', 'zaman', 'profil', 'yonetim'] as const;
type TabKey = (typeof TABS)[number];

export default async function CustomerDetailPage({ params, searchParams }: PageProps<'/admin/musteriler/[id]'>) {
  const ctx = await requirePagePermission('leads.read');
  const t = getT(MUSTERI_KARTI);
  const tCrm = getT(CRM);
  const { formatDate, formatDateTime, formatPhoneDisplay, formatRelativeDate } = getFormat();
  const { id } = await params;
  const sp = await searchParams;
  const detail = await getCustomerProfile(ctx, id);
  if (!detail) notFound();
  const { customer, mode, leads, appointments, collections, contacts, tags, duplicates, lastActivityAt } = detail;
  const anonymized = Boolean(customer.anonymizedAt);
  const writable = ctx.canUseFeature('crm.customers');
  const canEdit = ctx.can('leads.update') && writable && !anonymized;
  const canManagePrivacy = ctx.can('leads.delete');
  const showManage = canManagePrivacy || ctx.can('data.export') || (mode.available && ctx.can('leads.update'));
  const showTimeline = ctx.hasFeature('crm.timeline');
  const showCriteria = canReadCriteria(ctx);
  const showTasks = canReadTasks(ctx);
  const tabs = TABS.filter(
    (k) => (k !== 'yonetim' || showManage) && (k !== 'zaman' || showTimeline) && (k !== 'profil' || !anonymized) && (k !== 'kriterler' || showCriteria) && (k !== 'gorevler' || showTasks),
  );
  const requested = firstParam(sp.sekme) as TabKey | undefined;
  const tab: TabKey = tabs.some((k) => k === requested) ? requested! : 'ozet';

  const [members, allTags, assignable, timeline] = await Promise.all([
    getMembers(ctx),
    mode.available && tab === 'profil' ? listTags(ctx) : Promise.resolve([]),
    mode.available && tab === 'profil' ? getAssignableMembers(ctx) : Promise.resolve([]),
    tab === 'zaman' ? getCustomerTimeline(ctx, customer.id) : Promise.resolve(null),
  ]);
  // P2-D · arama kriterleri (yalnız sekme açıkken)
  const criteria = tab === 'kriterler' ? await loadCriteria(ctx, customer.id, memberNameOf(members)) : null;
  // P3-1 · KARAYS Match: kriterlere uyan yayındaki ilanlar (yalnız okuma; paket / eski şema durumunda bölüm bilgi gösterir)
  const matches = criteria?.available && !anonymized ? await getCriteriaMatches(ctx, criteria.items.filter((c) => c.status === 'active').map((c) => c.id)) : null;
  // P3-2 · işaret durumu (tablo yoksa null: düğme gösterilmez); işaret yalnız yazma hakkıyla (kısıtlı abonelikte yok)
  const marks = matches?.available && !matches.locked && !matches.suspended ? await getMatchMarks(ctx, Object.keys(matches.byCriteria)) : null;
  const canMark = Boolean(marks) && ctx.can('leads.update') && ctx.canUseFeature('match.core');
  // P2-C1 · görevler (yalnız sekme açıkken): bu müşteriye bağlı açık ve kapanmış görevler
  const [taskAccess, customerTasks] =
    tab === 'gorevler' ? await Promise.all([getTaskAccess(ctx), listTasks(ctx, { customerId: customer.id, status: 'all', sort: 'due', limit: 100 })]) : [null, null];
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const tel = anonymized ? null : telHref(customer.phone);
  // Hazır ileti müşteriye gider: panel dili ne olursa olsun Türkçedir (talep ekranındaki kuralla aynı)
  const wa = anonymized ? null : whatsappHref(customer.phone, trCevirici(MUSTERI_KARTI)('selam', { ad: customer.fullName.split(' ')[0] }));
  const mail = !anonymized && customer.email ? `mailto:${customer.email}` : null;
  const assigneeName = customer.assignedTo ? (memberName.get(customer.assignedTo) ?? t('ekipUyesi')) : null;
  const openLeadList = leads.filter((l) => l.status !== 'closed' && l.status !== 'cancelled');
  const upcoming = appointments.filter((a) => (a.status === 'requested' || a.status === 'confirmed') && a.scheduled_at >= new Date().toISOString()).slice(0, 3);
  const href = (k: TabKey) => `/admin/musteriler/${customer.id}${k === 'ozet' ? '' : `?sekme=${k}`}`;

  return (
    <div className={cn((tel || wa || mail) && 'pb-24 md:pb-0')}>
      <AdminPageHeader
        back={{ href: '/admin/musteriler', label: t('musteriler') }}
        title={customer.fullName}
        status={
          <span className="flex flex-wrap gap-1.5">
            {customer.stage && <Badge variant={LIFECYCLE_TONES[customer.stage]}>{tCrm(`musteriAsamasi.${customer.stage}`)}</Badge>}
            {customer.customerType && <Badge variant="neutral">{tCrm(`musteriTuru.${customer.customerType}`)}</Badge>}
            {customer.archivedAt && <Badge variant="neutral">{t('arsivde')}</Badge>}
            {anonymized && <Badge variant="warning">{t('anonimlesti')}</Badge>}
          </span>
        }
        description={
          customer.source
            ? t('kayitKaynakli', { tarih: formatDate(customer.createdAt), kaynak: tCrm(`talepKaynagi.${customer.source}`) })
            : t('kayit', { tarih: formatDate(customer.createdAt) })
        }
        actions={
          <span className="hidden gap-2 md:flex">
            <QuickActions tel={tel} wa={wa} mail={mail} />
          </span>
        }
      />

      {anonymized && (
        <p role="status" className="mb-5 flex items-start gap-2.5 rounded-xl bg-warning-soft p-4 text-[13.5px] text-warning">
          <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t('anonimUyari', { tarih: formatDate(customer.anonymizedAt!) })}
        </p>
      )}

      <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: t('acikTalep'),
            value: `${openLeadList.length} / ${leads.length}`,
          },
          { label: t('randevu'), value: String(detail.appointmentCount) },
          {
            label: t('sonTemas'),
            value: lastActivityAt ? formatRelativeDate(lastActivityAt) : '—',
          },
          {
            label: t('sorumlu'),
            value: mode.available ? (assigneeName ?? t('ortakHavuz')) : '—',
          },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs">
            <dt className="text-[12px] font-semibold text-muted-foreground">{s.label}</dt>
            <dd className="numeric mt-0.5 line-clamp-2 text-[16px] font-semibold break-words">{s.value}</dd>
          </div>
        ))}
      </dl>

      <nav
        aria-label={t('bolumler')}
        className="sticky top-0 z-10 -mx-4 mb-6 border-b border-border bg-background/95 px-4 sm:mx-0 sm:px-0"
      >
        <ul className="flex gap-1 overflow-x-auto px-0.5 py-0.5">
          {tabs.map((k) => (
            <li key={k}>
              <Link
                href={href(k)}
                aria-current={tab === k ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center border-b-2 px-3.5 text-[14px] font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none',
                  tab === k ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`sekme.${k}`)}
                {k === 'talepler' && <span className="numeric ml-1.5 rounded-full bg-surface-muted px-1.5 text-[12px]">{leads.length}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === 'ozet' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-6">
            {duplicates.length > 0 && canManagePrivacy && (
              <p className="rounded-xl border border-warning/30 bg-warning-soft/60 px-4 py-3 text-[13.5px]">
                {t('kopyaVar', { n: duplicates.length })}{' '}
                <Link href={href('yonetim')} className="font-semibold underline">
                  {t('kopyaIncele')}
                </Link>
              </p>
            )}
            <LeadList
              leads={openLeadList.length ? openLeadList : leads.slice(0, 5)}
              title={openLeadList.length ? t('acikTalepler', { adet: openLeadList.length }) : t('sonTalepler')}
            />
            {upcoming.length > 0 && (
              <Panel title={t('yaklasanRandevular')} bodyClassName="p-0 sm:p-0">
                <ul className="divide-y divide-border">
                  {upcoming.map((a) => (
                    <li key={a.id} className="flex min-h-14 items-center gap-4 px-5 py-3 sm:px-6">
                      <span className="min-w-0 flex-1">
                        <span className="numeric block text-[14px] font-semibold">{formatDateTime(a.scheduled_at)}</span>
                        <span className="block truncate text-[12.5px] text-muted-foreground">{one(a.property)?.title ?? t('genelGorusme')}</span>
                      </span>
                      <Badge variant={APPOINTMENT_STATUS_TONES[a.status]}>{tCrm(`randevuDurumu.${a.status}`)}</Badge>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
          <aside className="space-y-6">
            <Panel title={t('iletisim')}>
              <dl className="space-y-2.5 text-[14px]">
                {!anonymized && customer.phone && <Row label={t('telefon')} value={formatPhoneDisplay(customer.phone)} />}
                {!anonymized && customer.email && <Row label={t('eposta')} value={customer.email} />}
                {contacts.map((c) => (
                  <Row key={c.id} label={c.label ?? tCrm(`iletisim.${c.kind}`)} value={c.value} />
                ))}
                {customer.preferredContact && <Row label={t('tercih')} value={tCrm(`iletisim.${customer.preferredContact}`)} />}
                {customer.area && <Row label={t('bolge')} value={customer.area} />}
              </dl>
              {tags.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={t('etiketler')}>
                  {tags.map((tag) => (
                    <li key={tag.id} className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[12px] font-semibold text-primary">
                      {tag.name}
                    </li>
                  ))}
                </ul>
              )}
              {!anonymized && mode.available && (
                <Link href={href('profil')} className="mt-4 inline-block text-[13px] font-semibold text-primary-ink hover:underline">
                  {t('profilDuzenle')}
                </Link>
              )}
              {customer.kvkkConsentAt && (
                <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-success">
                  <ShieldCheck className="size-4" aria-hidden /> {t('kvkkOnayi', { tarih: formatDate(customer.kvkkConsentAt) })}
                </p>
              )}
            </Panel>
            {mode.available && !mode.seesAll && (
              <p className="flex items-start gap-2 text-[12.5px] text-muted-foreground">
                <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden /> {t('atamaNotu')}
              </p>
            )}
          </aside>
        </div>
      )}

      {tab === 'talepler' && (
        <div className="space-y-6">
          <LeadList leads={leads} title={t('taleplerSayi', { adet: leads.length })} />
          {appointments.length > 0 && (
            <Panel title={t('randevular')} bodyClassName="p-0 sm:p-0">
              <ul className="divide-y divide-border">
                {appointments.map((a) => (
                  <li key={a.id} className="flex min-h-14 items-center gap-4 px-5 py-3 sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="numeric block text-[14px] font-semibold">{formatDateTime(a.scheduled_at)}</span>
                      <span className="block truncate text-[12.5px] text-muted-foreground">{one(a.property)?.title ?? t('genelGorusme')}</span>
                    </span>
                    <Badge variant={APPOINTMENT_STATUS_TONES[a.status]}>{tCrm(`randevuDurumu.${a.status}`)}</Badge>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {collections.length > 0 && (
            <Panel title={t('seckiler')} bodyClassName="p-0 sm:p-0">
              <ul className="divide-y divide-border">
                {collections.map((c) => (
                  <li key={c.id}>
                    <Link href={`/admin/koleksiyonlar/${c.id}`} className="flex min-h-14 items-center gap-4 px-5 py-3 hover:bg-surface-muted/50 sm:px-6">
                      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.title}</span>
                      <span className="text-[12.5px] text-muted-foreground">{t('goruntulenme', { n: c.view_count })}</span>
                      {c.revoked_at && <Badge variant="neutral">{t('seckiIptal')}</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}

      {tab === 'kriterler' && criteria && (
        <Panel title={t('sekme.kriterler')} description={t('kriterAciklama')}>
          {criteria.available ? (
            <PanelSozluk moduller={KRITER_MODULLERI}>
              <CriteriaList
                customerId={customer.id}
                items={criteria.items}
                history={criteria.history}
                taxonomy={criteria.taxonomy}
                neighborhoodNames={criteria.neighborhoodNames}
                canWrite={canWriteCriteria(ctx) && !anonymized}
                canCreate={canWriteCriteria(ctx) && ctx.can('leads.create') && !anonymized && !customer.archivedAt}
              />
            </PanelSozluk>
          ) : (
            <p className="text-[13.5px] text-muted-foreground">{t('kriterKapali')}</p>
          )}
        </Panel>
      )}
      {tab === 'kriterler' && criteria?.available && matches && (
        <Panel
          title={t('uygunIlanlar')}
          description={t('uygunAciklama')}
          className="mt-4"
        >
          {matches.available && !matches.locked && !matches.suspended ? (
            criteria.items.some((c) => c.status === 'active') ? (
              <PanelSozluk moduller={ESLESME_MODULLERI}>
                <div className="space-y-5">
                  {criteria.items
                    .filter((c) => c.status === 'active')
                    .map((c, i) => (
                      <CriteriaMatchList
                        key={c.id}
                        title={t('kriterNo', { no: i + 1 })}
                        result={matches.byCriteria[c.id]}
                        marks={marks ? { criteriaId: c.id, byPair: marks, canWrite: canMark } : undefined}
                      />
                    ))}
                </div>
              </PanelSozluk>
            ) : (
              <p className="text-[13.5px] text-muted-foreground">{t('kriterYok')}</p>
            )
          ) : (
            <MatchUnavailable state={matches} />
          )}
        </Panel>
      )}

      {tab === 'gorevler' && taskAccess && customerTasks && (
        <PanelSozluk moduller={GOREV_MODULLERI}>
          <CustomerTasks
            tasks={customerTasks.tasks}
            available={customerTasks.available}
            perms={{
              write: taskAccess.write && !anonymized && !customer.archivedAt,
              close: taskAccess.close,
              actor: taskAccess.actor,
              members: taskAccess.members,
              currentUserId: ctx.user.id,
            }}
            customerId={customer.id}
            customerName={customer.fullName}
          />
        </PanelSozluk>
      )}

      {tab === 'zaman' && (
        <Panel title={t('yolculuk')} description={t('yolculukAciklama')}>
          {timeline === null ? (
            <p className="text-[13.5px] text-muted-foreground">{t('yolculukKapali')}</p>
          ) : (
            <CustomerTimeline items={timeline} memberName={memberName} />
          )}
        </Panel>
      )}

      {tab === 'profil' && (
        <PanelSozluk moduller={MUSTERI_FORMU_MODULLERI}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Panel title={t('bilgiler')}>
              <CustomerEditForm
                id={customer.id}
                initial={{
                  full_name: customer.fullName,
                  phone: customer.phone,
                  email: customer.email,
                  notes: customer.notes,
                }}
                disabled={!canEdit}
              />
            </Panel>
            {mode.available && (
              <div className="space-y-6">
                <Panel title={t('sekme.profil')}>
                  <CustomerProfileForm
                    id={customer.id}
                    initial={{
                      stage: customer.stage,
                      customerType: customer.customerType,
                      preferredContact: customer.preferredContact,
                      area: customer.area,
                    }}
                    disabled={!canEdit}
                  />
                </Panel>
                {mode.canAssign && ctx.can('leads.update') && assignable.length > 0 && (
                  <Panel
                    title={t('sorumluDanisman')}
                    description={t('atamaAciklama')}
                  >
                    <AutoSaveSelect
                      label={t('sorumlu')}
                      value={customer.assignedTo}
                      allowEmpty
                      emptyLabel={t('havuzAtanmamis')}
                      options={assignable.map((m) => ({
                        value: m.id,
                        label: m.name,
                      }))}
                      onSave={async (value) => {
                        'use server';
                        return assignCustomer(customer.id, value);
                      }}
                    />
                  </Panel>
                )}
                <Panel title={t('etiketler')} description={t('etiketAciklama')}>
                  <CustomerTags customerId={customer.id} tags={tags} allTags={allTags} canEdit={canEdit} />
                </Panel>
                <Panel title={t('ekIletisim')}>
                  <CustomerContacts customerId={customer.id} contacts={contacts} canEdit={canEdit} />
                </Panel>
              </div>
            )}
          </div>
        </PanelSozluk>
      )}

      {tab === 'yonetim' && (
        <PanelSozluk moduller={MUSTERI_FORMU_MODULLERI}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {duplicates.length > 0 && canManagePrivacy && (
              <Panel
                title={t('kopyalar')}
                description={t('kopyalarAciklama')}
              >
                <ul className="divide-y divide-border">
                  {duplicates.map((d) => (
                    <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                      <Link href={`/admin/musteriler/${d.id}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold hover:underline">
                        {d.fullName}
                        <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">{formatDate(d.createdAt)}</span>
                      </Link>
                      {writable && <DuplicateMerge keepId={customer.id} keepName={customer.fullName} candidate={d} />}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            <Panel title={t('kisiselVeri')} variant="danger" description={t('kisiselVeriAciklama')}>
              <div className="flex flex-col gap-2">
                {ctx.can('data.export') && (
                  <>
                    <Button asChild variant="outline" size="sm" className="justify-start">
                      <a href={`/api/admin/musteriler/${customer.id}/kisisel-veri`} download>
                        <Download /> {t('veriIndir')}
                      </a>
                    </Button>
                    <p className="text-[12.5px] text-muted-foreground">
                      {t('veriNotu')}
                    </p>
                  </>
                )}
                {mode.available && ctx.can('leads.update') && !anonymized && (
                  <ActionButton
                    className="justify-start"
                    action={async () => {
                      'use server';
                      return setCustomerArchived(customer.id, !customer.archivedAt);
                    }}
                  >
                    {customer.archivedAt ? (
                      <>
                        <ArchiveRestore /> {t('arsivdenCikar')}
                      </>
                    ) : (
                      <>
                        <Archive /> {t('arsivle')}
                      </>
                    )}
                  </ActionButton>
                )}
                {mode.available && canManagePrivacy && !anonymized && (
                  <ActionButton
                    variant="danger-ghost"
                    className="justify-start"
                    confirm={{
                      title: t('anonimSoru'),
                      description: t('anonimSoruAciklama'),
                      confirmLabel: t('anonimOnay'),
                      destructive: true,
                    }}
                    action={async () => {
                      'use server';
                      return anonymizeCustomer(customer.id);
                    }}
                  >
                    <EyeOff /> {t('anonimDugme')}
                  </ActionButton>
                )}
                {canManagePrivacy && (
                  <ActionButton
                    variant="danger-ghost"
                    className="justify-start"
                    redirectTo="/admin/musteriler"
                    confirm={{
                      title: t('silSoru'),
                      description: t('silAciklama'),
                      confirmLabel: t('sil'),
                    }}
                    action={async () => {
                      'use server';
                      return setCustomerDeleted(customer.id, true);
                    }}
                  >
                    <Trash2 /> {t('silDugme')}
                  </ActionButton>
                )}
                {mode.available && ctx.role === 'owner' && <PurgeCustomerDialog id={customer.id} name={customer.fullName} />}
              </div>
            </Panel>
          </div>
        </PanelSozluk>
      )}

      {(tel || wa || mail) && (
        <div
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
          role="region"
          aria-label={t('hizliIletisim')}
          data-fixed-bottom-bar
        >
          <div className="flex gap-2 [&>*]:flex-1">
            <QuickActions tel={tel} wa={wa} mail={mail} />
          </div>
        </div>
      )}
    </div>
  );
}

function QuickActions({ tel, wa, mail }: { tel: string | null; wa: string | null; mail: string | null }) {
  const t = getT(MUSTERI_KARTI);
  return (
    <>
      {tel && (
        <Button asChild variant="outline" size="sm">
          <a href={tel}>
            <Phone /> {t('araDugme')}
          </a>
        </Button>
      )}
      {wa && (
        <Button asChild variant="whatsapp" size="sm">
          <a href={wa} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon className="size-4" /> WhatsApp
          </a>
        </Button>
      )}
      {mail && (
        <Button asChild variant="outline" size="sm">
          <a href={mail}>
            <Mail /> {t('eposta')}
          </a>
        </Button>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-[12.5px] text-muted-foreground">{label}</dt>
      <dd className="numeric min-w-0 truncate text-right font-medium">{value}</dd>
    </div>
  );
}

type LeadItem = {
  id: string;
  status: LeadStatus;
  source: LeadSource;
  intent: LeadIntent | null;
  created_at: string;
  property: { title: string } | { title: string }[] | null;
};

function LeadList({ leads, title }: { leads: LeadItem[]; title: string }) {
  const t = getT(MUSTERI_KARTI);
  const tCrm = getT(CRM);
  const { formatRelativeDate } = getFormat();
  return (
    <Panel title={title} bodyClassName="p-0 sm:p-0">
      {leads.length === 0 ? (
        <p className="px-6 py-5 text-sm text-muted-foreground">{t('talepYok')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {leads.map((l) => (
            <li key={l.id}>
              <Link href={`/admin/talepler/${l.id}`} className="flex min-h-14 items-center gap-4 px-5 py-3 hover:bg-surface-muted/50 sm:px-6">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">
                    {one(l.property)?.title ?? (l.intent ? tCrm(`talepAmaci.${l.intent}`) : t('genelTalep'))}
                  </span>
                  <span className="block text-[12.5px] text-muted-foreground">
                    {tCrm(`talepKaynagi.${l.source}`)} · {formatRelativeDate(l.created_at)}
                  </span>
                </span>
                <ToneStatus tone={LEAD_STATUS_TONES[l.status]}>{tCrm(`talepDurumu.${l.status}`)}</ToneStatus>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const memberNameOf = (members: { id: string; name: string }[]) => new Map(members.map((m) => [m.id, m.name]));

async function loadCriteria(ctx: Parameters<typeof getCustomerCriteria>[0], customerId: string, memberName: Map<string, string>) {
  const t = getT(MUSTERI_KARTI);
  const [{ available, items }, { tax, client }] = await Promise.all([getCustomerCriteria(ctx, customerId), getCriteriaTaxonomy()]);
  const history = available ? await getCriteriaHistory(ctx, items.map((c) => c.id)) : [];
  const usedHoods = new Set(items.flatMap((c) => c.locations.map((l) => l.neighborhoodId).filter((x): x is number => x !== null)));
  const neighborhoodNames: Record<number, string> = {};
  for (const n of tax.neighborhoods) if (usedHoods.has(n.id)) neighborhoodNames[n.id] = n.name;
  const view: CriteriaView[] = items.map((c) => ({
    id: c.id,
    leadId: c.leadId,
    title: c.title,
    listingType: c.listingType,
    category: c.category,
    propertyTypeIds: c.propertyTypeIds,
    locationAny: c.locationAny,
    locations: c.locations,
    budgetMin: c.budgetMin,
    budgetMax: c.budgetMax,
    currency: c.currency,
    budgetAny: c.budgetAny,
    m2Min: c.m2Min,
    m2Max: c.m2Max,
    m2Any: c.m2Any,
    roomCounts: c.roomCounts,
    requiredFeatureIds: c.requiredFeatureIds,
    preferredFeatureIds: c.preferredFeatureIds,
    priority: c.priority,
    validUntil: c.validUntil,
    status: c.status,
    notes: c.notes,
    source: c.source,
    version: c.version,
    updatedAt: c.updatedAt,
  }));
  return {
    available,
    items: view,
    history: history.map((e) => ({ id: e.id, criteriaId: e.criteriaId, version: e.version, action: e.action, at: e.at, by: e.changedBy ? (memberName.get(e.changedBy) ?? t('ekipUyesi')) : null })),
    neighborhoodNames,
    taxonomy: client,
  };
}

function CustomerTasks({
  tasks,
  available,
  perms,
  customerId,
  customerName,
}: {
  tasks: TaskView[];
  available: boolean;
  perms: TaskListPermissions;
  customerId: string;
  customerName: string;
}) {
  const t = getT(MUSTERI_KARTI);
  const open = tasks.filter((x) => x.status === 'open');
  const closed = tasks.filter((x) => x.status !== 'open');
  return (
    <Panel
      title={t('sekme.gorevler')}
      description={t('gorevAciklama')}
      actions={<NewTaskButton perms={perms} size="sm" preset={{ customerId, customerName }} />}
    >
      {!available ? (
        <p className="text-[13.5px] text-muted-foreground">{t('gorevKapali')}</p>
      ) : (
        <>
          <TaskList tasks={open} perms={perms} showLinks={false} emptyText={t('gorevYok')} ariaLabel={t('acikGorevler')} />
          {closed.length > 0 && (
            <details className="mt-4 rounded-xl border border-border">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 text-[13.5px] font-semibold">{t('kapaliGorevlerSayi', { adet: closed.length })}</summary>
              <div className="border-t border-border px-4">
                <TaskList tasks={closed} perms={perms} showLinks={false} ariaLabel={t('kapaliGorevler')} />
              </div>
            </details>
          )}
        </>
      )}
    </Panel>
  );
}
