import type { Metadata } from 'next';
import { ShieldCheck, Users } from 'lucide-react';
import { AutoSaveSelect } from '@/components/panel/action-controls';
import { InviteActions, MemberMenu, NewMemberDialog } from '@/components/admin/users/member-controls';
import { MfaPolicyToggle } from '@/components/admin/mfa/mfa-policy';
import { AdminPageHeader, EmptyPanel, Panel, TableWrap, td, Th } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { updateMemberRole } from '@/app/actions/admin-users';
import { formatDate, formatDateTime, formatRelativeDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { readOrThrow } from '@/lib/supabase/read';
import { assignableRoles, PERMISSION_LABELS, roleDescription, ROLE_LABELS, ROLE_PERMISSIONS, ROLES, type OrgRole } from '@/platform/auth/permissions';
import { requirePagePermission } from '@/platform/auth/session';
import { memberResetDenial } from '@/modules/platform/member-reset';
import { SITE_ONLY_CLOSED_PERMISSIONS } from '@/platform/features/site-only';
import { memberInvitationsAvailable } from '@/modules/platform/invitations/member';
import { listPendingMemberInvites } from '@/modules/platform/invitations/member-invite';
import { TransferForm } from '@/components/admin/crm/transfer-form';
import { getCrmMode } from '@/modules/crm/customers';

export const metadata: Metadata = { title: 'Kullanıcılar' };

export default async function UsersPage() {
  const ctx = await requirePagePermission('users.manage');
  const [{ data, error }, { data: mfaRows }, { data: org }, { data: accountRows }, crmMode, invites] = await Promise.all([
    ctx.supabase.rpc('list_org_members', { p_org: ctx.org.id }),
    readOrThrow('İki adımlı doğrulama durumu', ctx.supabase.rpc('org_member_mfa_status', { p_org: ctx.org.id })),
    readOrThrow('Ofis bilgisi', ctx.supabase.from('organizations').select('require_admin_mfa').eq('id', ctx.org.id).maybeSingle()),
    readOrThrow('Hesap durumları', ctx.supabase.rpc('org_member_account_states', { p_org: ctx.org.id })),
    getCrmMode(ctx),
    // Bekleyen ekip davetleri (G-4); tablo yoksa (migration öncesi şema) boş
    listPendingMemberInvites(ctx),
  ]);
  // Süresi dolmamış bekleyen davet bir koltuk ayırır (veritabanı kuralı: _member_invite_seats_full)
  const reserved = invites.filter((i) => !i.expired).length;
  // Hesabını henüz etkinleştirmemiş üyeler (davet bekliyor); fonksiyon yoksa (migration öncesi) boş
  const accounts = new Map((accountRows ?? []).map((r) => [r.user_id, r]));
  const canInvite = memberInvitationsAvailable();
  const INVITE_LABEL: Record<string, string> = { not_sent: 'Davet gönderilmedi', pending: 'Davet bekliyor', expired: 'Davetin süresi doldu' };
  const members = data ?? [];
  const mfaOn = new Set((mfaRows ?? []).filter((r) => r.mfa_enabled).map((r) => r.user_id));
  const active = members.filter((m) => m.status === 'active').length;
  const limit = ctx.plan.limits.users;
  const full = limit !== null && active + reserved >= limit;
  const roles = assignableRoles(ctx.role);
  // Kipte kapalı izinler hiçbir rolde geçerli değildir (applySiteOnly): listede de yazılmaz
  const permissionsOf = (r: OrgRole) => ROLE_PERMISSIONS[r].filter((p) => !(ctx.siteOnly && SITE_ONLY_CLOSED_PERMISSIONS.has(p)));
  const showTransfer = crmMode.available && ctx.hasFeature('crm.customers');

  return (
    <>
      <AdminPageHeader
        title="Kullanıcılar"
        breadcrumbs={[{ label: 'Ayarlar', href: '/admin/ayarlar' }, { label: 'Kullanıcılar' }]}
        description={`Ekibinizdeki kişiler ve rolleri · ${active} aktif kullanıcı${reserved ? ` + ${reserved} bekleyen davet` : ''}${limit ? ` / plan sınırı ${limit}` : ''}`}
        actions={<NewMemberDialog roles={roles} siteOnly={ctx.siteOnly} disabledReason={full ? 'Planınızın kullanıcı limitine ulaşıldı (bekleyen davetler de koltuk ayırır).' : undefined} />}
      />
      <Panel bodyClassName="p-0 sm:p-0">
        {error ? (
          <EmptyPanel icon={Users} title="Kullanıcılar yüklenemedi" description="Sayfayı yenileyerek tekrar deneyin." />
        ) : (
          <TableWrap caption="Ekip üyeleri" zebra className="[&_table]:min-w-[820px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>Kullanıcı</Th>
                <Th>Rol</Th>
                <Th>Durum</Th>
                <Th>Son giriş</Th>
                <Th>Eklenme</Th>
                <Th>
                  <span className="sr-only">İşlemler</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {members.map((m) => {
                const self = m.user_id === ctx.user.id;
                const locked = self || (m.role === 'owner' && ctx.role !== 'owner') || (m.role === 'admin' && ctx.role === 'admin');
                const name = m.full_name || m.email || 'Kullanıcı';
                return (
                  <tr key={m.user_id} className={cn(m.status === 'disabled' && 'bg-surface-muted/40')}>
                    <td className={cn(td, 'max-w-72')}>
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span className="truncate">{name}</span>
                        {self && <Badge variant="primary-soft">Siz</Badge>}
                        {accounts.get(m.user_id)?.account_pending ? (
                          <Badge variant={accounts.get(m.user_id)?.invitation_status === 'pending' ? 'info' : 'warning'}>
                            {INVITE_LABEL[accounts.get(m.user_id)?.invitation_status ?? 'not_sent'] ?? 'Hesap etkinleştirilmedi'}
                          </Badge>
                        ) : (
                          m.password_change_required && <Badge variant="warning">Şifre değişikliği bekliyor</Badge>
                        )}
                        {mfaOn.has(m.user_id) ? (
                          <Badge variant="success">2 adımlı doğrulama</Badge>
                        ) : (
                          org?.require_admin_mfa && (m.role === 'owner' || m.role === 'admin') && <Badge variant="warning">2 adımlı doğrulama kurulmadı</Badge>
                        )}
                      </p>
                      {m.email && <p className="truncate text-[12.5px] text-muted-foreground">{m.email}</p>}
                    </td>
                    <td className={cn(td, 'w-48')}>
                      {locked ? (
                        <span className="text-[14px] font-medium">{ROLE_LABELS[m.role]}</span>
                      ) : (
                        <AutoSaveSelect
                          label="Rol"
                          className="[&>span]:sr-only"
                          value={m.role}
                          options={(roles.includes(m.role) ? roles : [m.role, ...roles]).map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
                          onSave={async (value) => {
                            'use server';
                            return updateMemberRole(m.user_id, value ?? m.role);
                          }}
                        />
                      )}
                    </td>
                    <td className={td}>{m.status === 'active' ? <Badge variant="success">Aktif</Badge> : <Badge>Devre dışı</Badge>}</td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{m.last_sign_in_at ? formatRelativeDate(m.last_sign_in_at) : 'Hiç giriş yapmadı'}</td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{formatDate(m.created_at)}</td>
                    <td className={cn(td, 'text-right')}>
                      {!locked && <MemberMenu userId={m.user_id} name={name} email={m.email} status={m.status} canReset={memberResetDenial({ actorRole: ctx.role, actorAal: ctx.mfa.aal, targetRole: m.role, targetWasPrivileged: false }) === null} mfaEnabled={mfaOn.has(m.user_id)} canInvite={canInvite && Boolean(accounts.get(m.user_id)?.account_pending)} resetPending={Boolean(m.password_change_required)} />}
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
          title="Bekleyen davetler"
          description="Davet edilen kişi daveti kabul edince ekibe katılır. Süresi dolmamış her davet bir kullanıcı koltuğu ayırır; iptal edince koltuk boşalır."
          bodyClassName="p-0 sm:p-0"
        >
          <TableWrap caption="Bekleyen ekip davetleri" zebra className="[&_table]:min-w-[720px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>Davet edilen</Th>
                <Th>Rol</Th>
                <Th>Durum</Th>
                <Th>Geçerlilik</Th>
                <Th>
                  <span className="sr-only">İşlemler</span>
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
                    <td className={cn(td, 'w-40 text-[14px] font-medium')}>{ROLE_LABELS[i.role]}</td>
                    <td className={td}>
                      {i.expired ? <Badge variant="warning">Davetin süresi doldu</Badge> : i.sent ? <Badge variant="info">Davet bekliyor</Badge> : <Badge variant="warning">Davet gönderilemedi</Badge>}
                    </td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{formatDateTime(i.expiresAt)}</td>
                    <td className={cn(td, 'text-right')}>{!locked && <InviteActions inviteId={i.id} email={i.email} canResend={canInvite} />}</td>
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
          title="Kayıt devri"
          description="Ayrılan ya da görev değiştiren danışmanın müşteri, talep ve randevularını başka bir danışmana ya da ortak havuza toplu olarak aktarın."
        >
          <TransferForm members={members.map((m) => ({ id: m.user_id, name: m.full_name || m.email || 'Kullanıcı', active: m.status === 'active' }))} />
        </Panel>
      )}

      <Panel
        className="mt-6"
        title="Güvenlik politikası"
        description="Sahip ve yönetici hesapları tüm ofis verisine erişir; bu hesaplarda iki adımlı doğrulama önerilir."
      >
        <MfaPolicyToggle
          enabled={org?.require_admin_mfa ?? false}
          canChange={ctx.role === 'owner'}
          selfHasMfa={Boolean(ctx.mfa.factorId)}
        />
      </Panel>

      <Panel className="mt-6" title="Roller ve yetkiler" description="Yetkiler veritabanında da uygulanır; bir düğmenin gizlenmesi tek başına koruma değildir.">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ROLES.map((r: OrgRole) => (
            <details key={r} className="group rounded-xl border border-border p-4 open:bg-surface-muted/30">
              <summary className="flex cursor-pointer list-none items-start gap-3">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary-ink" aria-hidden />
                <span>
                  <span className="block text-[14.5px] font-bold">{ROLE_LABELS[r]}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{roleDescription(r, ctx.siteOnly)}</span>
                  <span className="mt-1.5 block text-[12.5px] font-semibold text-primary-ink group-open:hidden">Yetkileri göster ({permissionsOf(r).length})</span>
                </span>
              </summary>
              <ul className="mt-3 space-y-1 pl-8 text-[13px] text-foreground/85">
                {permissionsOf(r).map((p) => (
                  <li key={p} className="list-disc">
                    {PERMISSION_LABELS[p]}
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
