import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { KULLANICILAR } from '@/i18n/tr/panel/kullanicilar';
import { ShieldCheck, Users } from 'lucide-react';
import { AutoSaveSelect } from '@/components/panel/action-controls';
import { InviteActions, MemberMenu, NewMemberDialog } from '@/components/admin/users/member-controls';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { HESAP_MODULLERI, KAYIT_DEVRI_MODULLERI, UYE_MODULLERI } from '@/i18n/panel-moduller';
import { MfaPolicyToggle } from '@/components/admin/mfa/mfa-policy';
import { AdminPageHeader, EmptyPanel, Panel, TableWrap, td, Th } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { updateMemberRole } from '@/app/actions/admin-users';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { YETKILER } from '@/i18n/tr/panel/yetkiler';
import { getFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import { assignableRoles, ROLE_PERMISSIONS, ROLES, type OrgRole } from '@/platform/auth/permissions';
import { requirePagePermission } from '@/platform/auth/session';
import { memberResetDenial } from '@/modules/platform/member-reset';
import { memberInvitationsAvailable } from '@/modules/platform/invitations/member';
import { listPendingMemberInvites } from '@/modules/platform/invitations/member-invite';
import { TransferForm } from '@/components/admin/crm/transfer-form';
import { getCrmMode } from '@/modules/crm/customers';

export const generateMetadata = panelBasligi(KULLANICILAR, 'baslik');

export default async function UsersPage() {
  const t = await panelT(KULLANICILAR);
  const [tRol, tYetki] = [await panelT(ROLLER), await panelT(YETKILER)];
  const ctx = await requirePagePermission('users.manage');
  const { formatDate, formatDateTime, formatRelativeDate } = getFormat();
  const [{ data, error }, { data: mfaRows }, { data: org }, { data: accountRows }, crmMode, invites] = await Promise.all([
    ctx.supabase.rpc('list_org_members', { p_org: ctx.org.id }),
    ctx.supabase.rpc('org_member_mfa_status', { p_org: ctx.org.id }),
    ctx.supabase.from('organizations').select('require_admin_mfa').eq('id', ctx.org.id).maybeSingle(),
    ctx.supabase.rpc('org_member_account_states', { p_org: ctx.org.id }),
    getCrmMode(ctx),
    // Bekleyen ekip davetleri (G-4); tablo yoksa (migration öncesi şema) boş
    listPendingMemberInvites(ctx),
  ]);
  // Süresi dolmamış bekleyen davet bir koltuk ayırır (veritabanı kuralı: _member_invite_seats_full)
  const reserved = invites.filter((i) => !i.expired).length;
  // Hesabını henüz etkinleştirmemiş üyeler (davet bekliyor); fonksiyon yoksa (migration öncesi) boş
  const accounts = new Map((accountRows ?? []).map((r) => [r.user_id, r]));
  const canInvite = memberInvitationsAvailable();
  const INVITE_LABEL: Record<string, string> = { not_sent: t('davetGonderilmedi'), pending: t('davetBekliyor'), expired: t('davetDoldu') };
  const members = data ?? [];
  const mfaOn = new Set((mfaRows ?? []).filter((r) => r.mfa_enabled).map((r) => r.user_id));
  const active = members.filter((m) => m.status === 'active').length;
  const limit = ctx.plan.limits.users;
  const full = limit !== null && active + reserved >= limit;
  const roles = assignableRoles(ctx.role);
  const showTransfer = crmMode.available && ctx.hasFeature('crm.customers');

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        breadcrumbs={[{ label: t('ayarlar'), href: '/admin/ayarlar' }, { label: t('baslik') }]}
        description={`${t('aciklama')} · ${t('aktifSayisi', { n: active })}${reserved ? ` + ${t('davetSayisi', { n: reserved })}` : ''}${limit ? ` / ${t('planSiniri', { n: limit })}` : ''}`}
        actions={
          <PanelSozluk moduller={UYE_MODULLERI}>
            <NewMemberDialog roles={roles} disabledReason={full ? t('sinirDolu') : undefined} />
          </PanelSozluk>
        }
      />
      <Panel bodyClassName="p-0 sm:p-0">
        {error ? (
          <EmptyPanel icon={Users} title={t('yuklenemedi')} description={t('yuklenemediAciklama')} />
        ) : (
          <TableWrap caption={t('ekipUyeleri')} zebra className="[&_table]:min-w-[820px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t('kullanici')}</Th>
                <Th>{t('rol')}</Th>
                <Th>{t('durum')}</Th>
                <Th>{t('sonGiris')}</Th>
                <Th>{t('eklenme')}</Th>
                <Th>
                  <span className="sr-only">{t('islemler')}</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {members.map((m) => {
                const self = m.user_id === ctx.user.id;
                const locked = self || (m.role === 'owner' && ctx.role !== 'owner') || (m.role === 'admin' && ctx.role === 'admin');
                const name = m.full_name || m.email || t('kullanici');
                return (
                  <tr key={m.user_id} className={cn(m.status === 'disabled' && 'bg-surface-muted/40')}>
                    <td className={cn(td, 'max-w-72')}>
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span className="truncate">{name}</span>
                        {self && <Badge variant="primary-soft">{t('siz')}</Badge>}
                        {accounts.get(m.user_id)?.account_pending ? (
                          <Badge variant={accounts.get(m.user_id)?.invitation_status === 'pending' ? 'info' : 'warning'}>
                            {INVITE_LABEL[accounts.get(m.user_id)?.invitation_status ?? 'not_sent'] ?? t('etkinDegil')}
                          </Badge>
                        ) : (
                          m.password_change_required && <Badge variant="warning">{t('sifreBekliyor')}</Badge>
                        )}
                        {mfaOn.has(m.user_id) ? (
                          <Badge variant="success">{t('ikiAdim')}</Badge>
                        ) : (
                          org?.require_admin_mfa && (m.role === 'owner' || m.role === 'admin') && <Badge variant="warning">{t('ikiAdimYok')}</Badge>
                        )}
                      </p>
                      {m.email && <p className="truncate text-[12.5px] text-muted-foreground">{m.email}</p>}
                    </td>
                    <td className={cn(td, 'w-48')}>
                      {locked ? (
                        <span className="text-[14px] font-medium">{tRol(`rol.${m.role}`)}</span>
                      ) : (
                        <AutoSaveSelect
                          label={t('rol')}
                          className="[&>span]:sr-only"
                          value={m.role}
                          options={(roles.includes(m.role) ? roles : [m.role, ...roles]).map((r) => ({ value: r, label: tRol(`rol.${r}`) }))}
                          onSave={async (value) => {
                            'use server';
                            return updateMemberRole(m.user_id, value ?? m.role);
                          }}
                        />
                      )}
                    </td>
                    <td className={td}>{m.status === 'active' ? <Badge variant="success">{t('aktif')}</Badge> : <Badge>{t('devreDisi')}</Badge>}</td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{m.last_sign_in_at ? formatRelativeDate(m.last_sign_in_at) : t('hicGirmedi')}</td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{formatDate(m.created_at)}</td>
                    <td className={cn(td, 'text-right')}>
                      {!locked && <PanelSozluk moduller={UYE_MODULLERI}><MemberMenu userId={m.user_id} name={name} email={m.email} status={m.status} canReset={memberResetDenial({ actorRole: ctx.role, actorAal: ctx.mfa.aal, targetRole: m.role, targetWasPrivileged: false }) === null} mfaEnabled={mfaOn.has(m.user_id)} canInvite={canInvite && Boolean(accounts.get(m.user_id)?.account_pending)} resetPending={Boolean(m.password_change_required)} /></PanelSozluk>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>

      {invites.length > 0 && (
        <Panel
          className="mt-6"
          title={t('bekleyenDavetler')}
          description={t('bekleyenAciklama')}
          bodyClassName="p-0 sm:p-0"
        >
          <TableWrap caption={t('bekleyenTablo')} zebra className="[&_table]:min-w-[720px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t('davetEdilen')}</Th>
                <Th>{t('rol')}</Th>
                <Th>{t('durum')}</Th>
                <Th>{t('gecerlilik')}</Th>
                <Th>
                  <span className="sr-only">{t('islemler')}</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invites.map((i) => {
                // Sahip davetini yalnız sahip; yönetici davetini daveti gönderen ya da sahip yönetir (veritabanı kuralı)
                const locked = (i.role === 'owner' && ctx.role !== 'owner') || (i.role === 'admin' && ctx.role === 'admin' && i.invitedBy !== ctx.user.id);
                return (
                  <tr key={i.id} data-invite-row>
                    <td className={cn(td, 'max-w-72')}>
                      <p className="truncate font-semibold">{i.fullName}</p>
                      <p className="truncate text-[12.5px] text-muted-foreground">{i.email}</p>
                    </td>
                    <td className={cn(td, 'w-40 text-[14px] font-medium')}>{tRol(`rol.${i.role}`)}</td>
                    <td className={td}>
                      {i.expired ? <Badge variant="warning">{t('davetDoldu')}</Badge> : i.sent ? <Badge variant="info">{t('davetBekliyor')}</Badge> : <Badge variant="warning">{t('davetGonderilemedi')}</Badge>}
                    </td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{formatDateTime(i.expiresAt)}</td>
                    <td className={cn(td, 'text-right')}>{!locked && <PanelSozluk moduller={UYE_MODULLERI}><InviteActions inviteId={i.id} email={i.email} canResend={canInvite} /></PanelSozluk>}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </Panel>
      )}

      {showTransfer && members.length > 1 && (
        <Panel
          className="mt-6"
          title={t('kayitDevri')}
          description={t('kayitDevriAciklama')}
        >
          <PanelSozluk moduller={KAYIT_DEVRI_MODULLERI}>
            <TransferForm members={members.map((m) => ({ id: m.user_id, name: m.full_name || m.email || t('kullanici'), active: m.status === 'active' }))} />
          </PanelSozluk>
        </Panel>
      )}

      <Panel
        className="mt-6"
        title={t('guvenlik')}
        description={t('guvenlikAciklama')}
      >
        <PanelSozluk moduller={HESAP_MODULLERI}>
          <MfaPolicyToggle
            enabled={org?.require_admin_mfa ?? false}
            canChange={ctx.role === 'owner'}
            selfHasMfa={Boolean(ctx.mfa.factorId)}
          />
        </PanelSozluk>
      </Panel>

      <Panel className="mt-6" title={t('roller')} description={t('rollerAciklama')}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ROLES.map((r: OrgRole) => (
            <details key={r} className="group rounded-xl border border-border p-4 open:bg-surface-muted/30">
              <summary className="flex cursor-pointer list-none items-start gap-3">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary-ink" aria-hidden />
                <span>
                  <span className="block text-[14.5px] font-bold">{tRol(`rol.${r}`)}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{tRol(`rolAciklama.${r}`)}</span>
                  <span className="mt-1.5 block text-[12.5px] font-semibold text-primary-ink group-open:hidden">{t('yetkileriGoster', { n: ROLE_PERMISSIONS[r].length })}</span>
                </span>
              </summary>
              <ul className="mt-3 space-y-1 pl-8 text-[13px] text-foreground/85">
                {ROLE_PERMISSIONS[r].map((p) => (
                  <li key={p} className="list-disc">
                    {tYetki(`yetki.${p}`)}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </Panel>
    </>
  );
}
