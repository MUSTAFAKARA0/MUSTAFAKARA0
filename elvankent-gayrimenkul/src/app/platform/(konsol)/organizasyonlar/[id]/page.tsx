import { getT } from '#i18n';
import { OFIS_AYRINTI } from '@/i18n/tr/konsol/ofis-ayrinti';
import { notFound } from 'next/navigation';
import Link from '@/components/common/intent-link';
import { CheckCircle2, Circle, ExternalLink, Globe, Settings2 } from 'lucide-react';
import { AutoSaveSelect } from '@/components/panel/action-controls';
import { AuditList } from '@/components/panel/audit-list';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { PlanForm, TrialEndForm } from '@/components/platform/org-controls';
import { OrgNoteForm } from '@/components/platform/karay-forms';
import { PlatformDomainsPanel } from '@/components/platform/domains-panel';
import { OwnerInvitationCard } from '@/components/platform/owner-invitation';
import { OrgSetupCard } from '@/components/platform/org-setup-card';
import { OrgPaymentsPanel } from '@/components/platform/org-payments';
import { getOrgSetup } from '@/site-editor/setup';
import { findDesignFamily } from '@/site-factory/families';
import { getOwnerInvitation } from '@/modules/platform/invitations/service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { setOrganizationStatus } from '@/app/actions/platform';
import { getFormat } from '@/hooks/use-format';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { OFIS_SAYFASI_MODULLERI } from '@/i18n/panel-moduller';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { planAdi } from '@/i18n/konsol-plan';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { KURULUM_LISTESI } from '@/i18n/tr/panel/kurulum-listesi';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { vurgula } from '@/i18n/vurgula';
import { tasarimMetni } from '@/site-factory/tasarim-dili';
import { isUuid } from '@/lib/utils';
import { listAuditLogs } from '@/modules/audit/queries';
import { listOpenEndedOrgIds } from '@/modules/billing/open-ended';
import { extensionAvailable, trialPlanChangeAvailable } from '@/modules/billing/rpc-probe';
import { termPolicy, termRule } from '@/modules/billing/term-rules';
import { isOpenEndedActive } from '@/modules/billing/subscription-term';
import { listPlans, orgStatusLabels, subscriptionLabels } from '@/modules/platform/queries';
import { listCustomers } from '@/modules/platform/customers';
import { onboardingSteps } from '@/modules/platform/customer-status';
import { type OrgRole } from '@/platform/auth/permissions';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = konsolBasligi(OFIS_AYRINTI, 'baslik');

/** platform_users en çok bu kadar (en yeni) hesabı döndürür; veritabanı sınırıdır */
const USER_LIST_LIMIT = 500;

type Membership = { organization: string; slug: string; role: OrgRole; status: string };

export default async function PlatformOrgPage({ params }: PageProps<'/platform/organizasyonlar/[id]'>) {
  await konsolDili();
  const [t, d, k] = [getT(OFIS_AYRINTI), getT(KONSOL_DURUM), getT(ABONELIK_KURALI)];
  const kabuk = getT(KONSOL_KABUK);
  const { formatBytes, formatDate, formatDateTime, formatNumber, formatRelativeDate } = getFormat();
  const roller: Partial<Record<string, string>> = etiketHaritasi(ROLLER, 'rol', getT(ROLLER));
  const session = await requireSuperAdminPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [orgs, plans] = await Promise.all([listCustomers(session, undefined, d), listPlans(session)]);
  const org = orgs.find((o) => o.id === id);
  if (!org) notFound();
  // ST/D-2: süresiz aktif abonelik veritabanı tanımıyla (iptal bildirimi dahil); fonksiyon yoksa satırdaki alanlarla
  const openEnded = await listOpenEndedOrgIds(session, org.id);
  const openEndedNow = openEnded ? openEnded.has(org.id) : isOpenEndedActive(org);

  const [usersRes, logs, tenant, invitation, notesRes, setupRead, siteRes, entitlement, extensionReady, trialPlanReady] = await Promise.all([
    session.supabase.rpc('platform_users', { p_limit: USER_LIST_LIMIT }),
    listAuditLogs(session.supabase, { orgId: id, page: 1 }),
    org.status === 'active' ? getTenant(org.slug) : Promise.resolve(null),
    getOwnerInvitation(session, id),
    session.supabase.from('platform_org_notes').select('id, body, created_at, author_id').eq('organization_id', id).order('created_at', { ascending: false }).limit(30),
    getOrgSetup(session.supabase, id),
    session.supabase.from('site_configs').select('published').eq('organization_id', id).maybeSingle(),
    session.supabase.rpc('org_entitlement', { p_org: id }),
    // PX · fonksiyon yoksa uzatma formu kapalı gösterilir ve uyarı çalışan yola yönlendirir
    extensionAvailable(session.supabase),
    // TP · yalnız denemedeki ofiste sorulur; fonksiyon yoksa paket değişikliği kapalı gösterilir
    org.subscription_status === 'trialing' ? trialPlanChangeAvailable(session.supabase) : Promise.resolve(true),
  ]);
  const policy = termPolicy(entitlement.error ? null : entitlement.data?.[0]);
  const familyName = (fid: string | null | undefined) => (fid ? tasarimMetni(`aile.${fid}.ad`, findDesignFamily(fid)?.name ?? fid) : null);
  const publishedFamily = ((siteRes.data?.published ?? null) as { style?: { origin?: { family?: string } } } | null)?.style?.origin?.family ?? null;
  const notes = notesRes.data ?? [];
  const emails = new Map((usersRes.data ?? []).map((u) => [u.user_id, u.email]));
  const steps = onboardingSteps(org.flags, getT(KURULUM_LISTESI));
  const SITE_LABEL = { active: t('site.active'), draft: t('site.draft'), maintenance: t('site.maintenance') } as const;
  const members = (usersRes.data ?? [])
    .map((u) => ({ ...u, membership: (u.memberships as Membership[]).find((m) => m.slug === org.slug) }))
    .filter((u) => u.membership);
  const membersCut = (usersRes.data?.length ?? 0) >= USER_LIST_LIMIT;
  const owner = members.find((u) => u.membership!.role === 'owner' && u.membership!.status === 'active');
  const plan = plans.find((p) => p.id === org.plan_id);
  const status = orgStatusLabels(d)[org.status];
  const sub = org.subscription_status ? subscriptionLabels(d)[org.subscription_status] : null;
  const storageLimit = plan?.max_storage_mb ? plan.max_storage_mb * 1024 * 1024 : null;

  return (
    <PanelSozluk moduller={OFIS_SAYFASI_MODULLERI}>
      <>
        <AdminPageHeader
          title={org.name}
          back={{ href: '/platform/organizasyonlar', label: t('ofisler') }}
          description={
            <span className="flex flex-wrap items-center gap-2">
              {status && <Badge variant={status.tone}>{status.label}</Badge>}
              {org.is_default && <Badge variant="primary-soft">{t('varsayilan')}</Badge>}
              <span>
                {t('kimlik', { slug: org.slug, onek: org.reference_prefix, tarih: formatDate(org.created_at) })}
              </span>
            </span>
          }
          actions={
            <div className="flex flex-wrap gap-2">
              {tenant?.siteAddress && (
                <Button asChild variant="outline">
                  <a href={tenant.siteAddress} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> {t('siteyiAc')}
                  </a>
                </Button>
              )}
            </div>
          }
        />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0 space-y-6">
            <Panel
              title={t('musteriDurumu')}
              description={t('musteriDurumuAciklama')}
            >
              <div className="flex flex-wrap items-center gap-2" data-customer-status={org.customer.key}>
                <Badge variant={org.customer.tone}>{org.customer.label}</Badge>
                <span className="text-[13.5px] text-muted-foreground">
                  {t('kurulumOzeti', { n: org.progress.done, toplam: org.progress.total, durum: SITE_LABEL[org.siteStatus], yayin: org.publishedVersion > 0 ? ` · ${t('yayinSurumu', { surum: org.publishedVersion, zaman: org.publishedAt ? ` (${formatRelativeDate(org.publishedAt)})` : '' })}` : ` · ${t('hicYayinlanmadi')}` })}
                </span>
              </div>
              {org.customer.issues.length > 0 && (
                <ul className="mt-3 space-y-1 rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] text-danger">
                  {org.customer.issues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              )}
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {steps.map((st) => (
                  <li key={st.key} className="flex items-start gap-2 text-[13.5px]" data-step={st.key} data-done={st.done}>
                    {st.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
                    <span>
                      <span className={st.done ? 'font-semibold' : ''}>{st.label}</span>
                      {!st.required && <span className="text-muted-foreground"> {t('istegeBagli')}</span>}
                      <span className="block text-[12px] text-muted-foreground">{st.hint}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <Button asChild size="sm" variant="outline">
                  <Link href={`/platform/siteler/${org.id}`}>
                    <Settings2 /> {t('siteyiYonet')}
                  </Link>
                </Button>
              </div>
            </Panel>

            <Panel title={t('planVeAbonelik')} description={t('planAciklama')}>
              <p className="mb-4 flex flex-wrap items-center gap-2 text-[14px]">
                <span className="font-semibold">{(plan && planAdi(kabuk, plan)) ?? org.plan_id ?? t('planYok')}</span>
                {sub && <Badge variant={sub.tone}>{sub.label}</Badge>}
                {org.trial_ends_at && org.subscription_status === 'trialing' && <span className="text-muted-foreground">{t('denemeBitisi', { tarih: formatDate(org.trial_ends_at) })}</span>}
                {org.renewal_at && org.subscription_status !== 'trialing' && <span className="text-muted-foreground">{t('donemSonu', { tarih: formatDate(org.renewal_at) })}</span>}
              </p>
              {openEndedNow && (
                <p role="alert" data-testid="open-ended-warning" className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-[13.5px] text-warning">
                  {extensionReady
                    ? vurgula(
                        t('suresizUzat', { baglanti: t('odemelerUzat') }),
                        t('odemelerUzat'),
                        <a href="#odemeler" className="font-semibold underline underline-offset-2">
                          {t('odemelerUzat')}
                        </a>,
                      )
                    : t('suresizPlan')}
                </p>
              )}
              <PlanForm
                orgId={org.id}
                plans={plans.map((p) => ({ id: p.id, name: planAdi(kabuk, p) }))}
                current={org.plan_id}
                status={org.subscription_status}
                trialEndsAt={org.trial_ends_at ?? null}
                renewalAt={org.renewal_at ?? null}
                termRule={termRule('paid', policy, k)}
                trialPlanReady={trialPlanReady}
                aal2={session.mfa.aal === 'aal2'}
              />
              {org.subscription_status === 'trialing' && <TrialEndForm key={org.trial_ends_at} orgId={org.id} endsAt={org.trial_ends_at} termRule={termRule('trial', policy, k)} />}
            </Panel>

            <OrgPaymentsPanel session={session} orgId={org.id} subscriptionStatus={org.subscription_status} renewalAt={org.renewal_at ?? null} extensionReady={extensionReady} />

            <Panel title={t('alanAdlari')} description={t('alanAdlariAciklama')}>
              <PlatformDomainsPanel session={session} orgId={org.id} fallbackUrl={tenant?.siteAddress ?? null} />
            </Panel>

            <Panel title={t('notlar')} description={t('notlarAciklama')}>
              <OrgNoteForm orgId={org.id} />
              {notes.length > 0 && (
                <ul className="mt-5 divide-y divide-border border-t border-border" data-org-notes>
                  {notes.map((n) => (
                    <li key={n.id} className="py-3">
                      <p className="text-[12px] text-muted-foreground">
                        {formatDateTime(n.created_at)} · {n.author_id ? (emails.get(n.author_id) ?? t('karaysEkibi')) : t('silinmisKullanici')}
                      </p>
                      <p className="mt-1 text-[14px] whitespace-pre-line">{n.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title={t('sonIslemler')} bodyClassName="p-0 sm:p-0">
              {logs.rows.length === 0 ? <EmptyPanel icon={Globe} title={t('kayitYok')} /> : <AuditList rows={logs.rows.slice(0, 15)} linkTargets={false} />}
            </Panel>
          </div>

          <aside className="space-y-6">
            <Panel title={t('hesapDurumu')}>
              <AutoSaveSelect
                label={t('durum')}
                value={org.status}
                disabled={org.is_default}
                options={[
                  { value: 'active', label: t('hesap.active') },
                  { value: 'suspended', label: t('hesap.suspended') },
                  { value: 'cancelled', label: t('hesap.cancelled') },
                ]}
                confirm={{
                  active: { title: t('acBaslik', { ad: org.name }), description: t('acAciklama'), confirmLabel: t('acOnay') },
                  suspended: { title: t('askiBaslik', { ad: org.name }), description: t('kapaliAciklama'), confirmLabel: t('askiOnay') },
                  cancelled: { title: t('kapatBaslik', { ad: org.name }), description: t('kapaliAciklama'), confirmLabel: t('kapatOnay') },
                }}
                onSave={async (value) => {
                  'use server';
                  return setOrganizationStatus(org.id, (value ?? 'active') as 'active' | 'suspended' | 'cancelled');
                }}
              />
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                {org.is_default ? t('varsayilanAskiya') : t('askiAciklama')}
              </p>
            </Panel>
            <Panel title={t('sahipHesabi')} description={t('sahipAciklama')}>
              <OwnerInvitationCard
                orgId={org.id}
                email={invitation?.email ?? owner?.email ?? org.ownerEmail}
                invitation={
                  invitation
                    ? { status: invitation.status, expiresAt: invitation.expiresAt, lastSentAt: invitation.lastSentAt, acceptedAt: invitation.acceptedAt, accountPending: invitation.accountPending }
                    : null
                }
              />
            </Panel>
            <Panel title={t('ilkKurulum')} description={t('ilkKurulumAciklama')}>
              <OrgSetupCard
                orgId={org.id}
                available={setupRead.available}
                setup={setupRead.setup}
                currentFamily={familyName(publishedFamily)}
                selectedFamily={familyName(setupRead.setup?.selectedFamily)}
              />
            </Panel>
            <Panel title={t('kullanim')}>
              <dl className="space-y-4 text-[13.5px]">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                  <dt className="font-semibold">{t('kullanici')}</dt>
                  <dd className="numeric text-right text-muted-foreground">
                    {formatNumber(Number(org.member_count))} / {plan?.max_users ?? t('sinirsiz')}
                  </dd>
                  {plan?.max_users ? <dd className="col-span-2 mt-2"><Progress value={(Number(org.member_count) / plan.max_users) * 100} label={t('kullaniciKullanimi')} /></dd> : null}
                </div>
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                  <dt className="font-semibold">{t('ilan')}</dt>
                  <dd className="numeric text-right text-muted-foreground">
                    {formatNumber(Number(org.property_count))} / {plan?.max_properties ?? t('sinirsiz')}
                  </dd>
                  {plan?.max_properties ? <dd className="col-span-2 mt-2"><Progress value={(Number(org.property_count) / plan.max_properties) * 100} label={t('ilanKullanimi')} /></dd> : null}
                </div>
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                  <dt className="font-semibold">{t('depolama')}</dt>
                  <dd className="numeric text-right text-muted-foreground">
                    {formatBytes(Number(org.storage_bytes))} / {storageLimit ? formatBytes(storageLimit) : t('sinirsiz')}
                  </dd>
                  {storageLimit ? <dd className="col-span-2 mt-2"><Progress value={(Number(org.storage_bytes) / storageLimit) * 100} label={t('depolamaKullanimi')} /></dd> : null}
                </div>
                <div className="flex justify-between gap-3 border-t border-border pt-3">
                  <dt>{t('yayindakiIlan')}</dt>
                  <dd className="numeric">{formatNumber(Number(org.published_count))}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{t('talep30')}</dt>
                  <dd className="numeric">{formatNumber(Number(org.leads_30d))}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{t('sonEtkinlik')}</dt>
                  <dd>{org.last_activity_at ? formatRelativeDate(org.last_activity_at) : '—'}</dd>
                </div>
              </dl>
            </Panel>
            <Panel title={t('uyeler')} bodyClassName="p-0 sm:p-0">
              {membersCut && (
                <p className="px-5 py-4 text-sm text-muted-foreground">
                  {t('uyelerSinirli', { n: USER_LIST_LIMIT })}
                </p>
              )}
              {members.length === 0 ? (
                membersCut ? null : <p className="px-5 py-4 text-sm text-muted-foreground">{t('uyeYok')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {members.map((u) => (
                    <li key={u.user_id} className="px-5 py-3">
                      <p className="truncate text-[14px] font-semibold">{u.full_name || u.email}</p>
                      <p className="truncate text-[12.5px] text-muted-foreground">
                        {u.email} · {roller[u.membership!.role] ?? u.membership!.role}
                        {u.membership!.status !== 'active' && ` · ${t('devreDisi')}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </aside>
        </div>
      </>
    </PanelSozluk>
  );
}
