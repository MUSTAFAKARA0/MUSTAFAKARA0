'use client';

import { useT } from '#i18n';
import { UYE_FORMU } from '@/i18n/tr/panel/uye-formu';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { Copy, KeyRound, Mail, MoreHorizontal, Power, ShieldOff, UserMinus, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, Input, Select } from '@/components/ui/form-controls';
import {
  createMember,
  removeMember,
  resendMemberInvitation,
  resendMemberResetLink,
  resendPendingInvite,
  resetMemberMfa,
  resetMemberPassword,
  revokePendingInvite,
  setMemberStatus,
} from '@/app/actions/admin-users';
import { memberDialogTitle } from '@/components/admin/users/member-dialog-title';
import { ROLLER } from '@/i18n/tr/panel/roller';
import type { OrgRole } from '@/platform/auth/permissions';

/**
 * Geçici şifre: YALNIZ yalıtılmış eski şema test ortamındaki üye ekleme yolu (createMemberLegacy, e-posta yapılandırılmamış)
 * kullanır. Şifre ve doğrulama sıfırlama (G-SEC-11) hiçbir zaman şifre göstermez; kişiye e-postayla bağlantı gider.
 * Yalnızca bir kez gösterilir; kaydedilmez ve loglanmaz.
 */
function TemporaryPassword({ email, password }: { email: string; password: string }) {
  const t = useT(UYE_FORMU);
  return (
    <div className="mt-5 space-y-4">
      <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
        <p className="text-[12.5px] font-semibold text-muted-foreground">{t('eposta')}</p>
        <p className="mt-0.5 text-[14.5px] font-semibold break-all">{email}</p>
        <p className="mt-3 text-[12.5px] font-semibold text-muted-foreground">{t('geciciSifre')}</p>
        <div className="mt-1 flex items-center gap-2">
          <code className="numeric flex-1 rounded-lg bg-surface px-3 py-2 font-mono text-[16px] tracking-wide select-all">{password}</code>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(password);
                toast.success(t('sifreKopyalandi'));
              } catch {
                toast.error(t('kopyalanamadi'));
              }
            }}
          >
            <Copy /> {t('kopyala')}
          </Button>
        </div>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-muted-foreground">
        <li>{t('geciciNot')}</li>
        <li>{t('geciciNot2')}</li>
        <li>{t('geciciNot3')}</li>
      </ul>
    </div>
  );
}

export function NewMemberDialog({ roles, disabledReason }: { roles: OrgRole[]; disabledReason?: string }) {
  const t = useT(UYE_FORMU);
  const tRol = useT(ROLLER);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [role, setRole] = useState<OrgRole>(roles.includes('agent') ? 'agent' : roles[roles.length - 1]);
  const [result, setResult] = useState<{ email: string; password: string | null; existing: boolean; invited: boolean; invitationSent: boolean; awaiting: boolean } | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setResult(null);
          setErrors({});
          setFormError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button disabled={Boolean(disabledReason)} title={disabledReason}>
          <UserPlus /> {t('yeniKullanici')}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={memberDialogTitle(result, t)}
        description={result ? undefined : t('yeniAciklama')}
        size="lg"
      >
        {result ? (
          <>
            {result.awaiting ? (
              result.invitationSent ? (
                <p className="mt-5 rounded-xl bg-success-soft p-4 text-[14px] text-success" data-member-invited>
                  {t('davetGitti', { email: result.email })}
                </p>
              ) : (
                <p className="mt-5 rounded-xl bg-warning-soft p-4 text-[14px] text-warning" data-member-invited>
                  {t('davetGitmedi')}
                </p>
              )
            ) : result.invited ? (
              result.invitationSent ? (
                <p className="mt-5 rounded-xl bg-success-soft p-4 text-[14px] text-success" data-member-invited>
                  {t('etkinlestirmeGitti', { email: result.email })}
                </p>
              ) : (
                <p className="mt-5 rounded-xl bg-warning-soft p-4 text-[14px] text-warning" data-member-invited>
                  {t('etkinlestirmeGitmedi')}
                </p>
              )
            ) : result.password ? (
              <TemporaryPassword email={result.email} password={result.password} />
            ) : (
              <p className="mt-5 rounded-xl bg-success-soft p-4 text-[14px] text-success">
                {t('mevcutHesap')}
              </p>
            )}
            <div className="mt-6 flex justify-end">
              <Button
                onClick={() => {
                  // Pencere yeniden açıldığında önceki sonuç değil boş form görünsün
                  setOpen(false);
                  setResult(null);
                }}
              >
                {t('tamam')}
              </Button>
            </div>
          </>
        ) : (
          <form
            className="mt-5 space-y-4"
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              setPending(true);
              setErrors({});
              setFormError(null);
              const res = await createMember({ full_name: String(fd.get('full_name') ?? ''), email: String(fd.get('email') ?? ''), role });
              setPending(false);
              if (!res.ok) {
                const next: Record<string, string> = {};
                for (const [k, v] of Object.entries(res.fieldErrors ?? {})) next[k] = v[0];
                setErrors(next);
                if (!Object.keys(next).length) setFormError(res.error);
                return;
              }
              setResult({ email: res.data.email, password: res.data.temporaryPassword, existing: res.data.existing, invited: res.data.invited, invitationSent: res.data.invitationSent, awaiting: res.data.awaitingAcceptance });
              router.refresh();
            }}
          >
            <Field label={t('adSoyad')} htmlFor="nm-name" required error={errors.full_name}>
              <Input id="nm-name" name="full_name" maxLength={100} autoComplete="off" required />
            </Field>
            <Field label={t('eposta')} htmlFor="nm-email" required error={errors.email} hint={t('epostaIpucu')}>
              <Input id="nm-email" name="email" type="email" maxLength={160} autoComplete="off" required />
            </Field>
            <Field label={t('rol')} htmlFor="nm-role" hint={tRol(`rolAciklama.${role}`)} error={errors.role}>
              <Select id="nm-role" value={role} onChange={(e) => setRole(e.target.value as OrgRole)}>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {tRol(`rol.${r}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {formError && (
              <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t('vazgec')}
              </Button>
              <Button type="submit" loading={pending}>
                {t('kullaniciEkle')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function MemberMenu({
  userId,
  name,
  email,
  status,
  canReset,
  mfaEnabled = false,
  canInvite = false,
  resetPending = false,
}: {
  userId: string;
  name: string;
  email: string | null;
  status: 'active' | 'disabled';
  canReset: boolean;
  mfaEnabled?: boolean;
  /** Hesap henüz etkinleştirilmedi ve e-posta yapılandırılmış: davet (yeniden) gönderilebilir */
  canInvite?: boolean;
  /** Şifre değişikliği bekliyor (ör. sıfırlama bağlantısı gidemedi ya da süresi doldu): bağlantı yeniden gönderilebilir */
  resetPending?: boolean;
}) {
  const t = useT(UYE_FORMU);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<null | 'disable' | 'remove' | 'reset' | 'mfa'>(null);

  async function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) {
    const res = await fn();
    if (!res.ok) {
      toast.error(res.error ?? t('yapilamadi'));
      return false;
    }
    toast.success(res.message ?? t('tamamlandi'));
    startTransition(() => router.refresh());
    return true;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-xs" variant="ghost" aria-label={t('islemler', { ad: name })}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {status === 'active' ? (
            <DropdownMenuItem onSelect={() => setConfirm('disable')}>
              <Power /> {t('devreDisiBirak')}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => void run(() => setMemberStatus(userId, 'active'))}>
              <Power /> {t('yenidenEtkinlestir')}
            </DropdownMenuItem>
          )}
          {canInvite && status === 'active' && (
            <DropdownMenuItem onSelect={() => void run(() => resendMemberInvitation(userId))}>
              <Mail /> {t('davetiTekrarGonder')}
            </DropdownMenuItem>
          )}
          {canReset && !canInvite && resetPending && status === 'active' && (
            <DropdownMenuItem onSelect={() => void run(() => resendMemberResetLink(userId))}>
              <Mail /> {t('baglantiyiYenidenGonder')}
            </DropdownMenuItem>
          )}
          {canReset && !canInvite && (
            <DropdownMenuItem onSelect={() => setConfirm('reset')}>
              <KeyRound /> {t('sifreBaglantisi')}
            </DropdownMenuItem>
          )}
          {canReset && mfaEnabled && (
            <DropdownMenuItem onSelect={() => setConfirm('mfa')}>
              <ShieldOff /> {t('ikiAdimSifirla')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setConfirm('remove')}>
            <UserMinus /> {t('ekiptenCikar')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirm === 'disable'}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={t('devreDisiBaslik', { ad: name })}
        description={t('devreDisiAciklama')}
        confirmLabel={t('devreDisiBirak')}
        onConfirm={() => run(() => setMemberStatus(userId, 'disabled'))}
      />
      <ConfirmDialog
        open={confirm === 'remove'}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={t('cikarBaslik', { ad: name })}
        description={t('cikarAciklama')}
        confirmLabel={t('ekiptenCikar')}
        destructive
        onConfirm={() => run(() => removeMember(userId))}
      />
      <ConfirmDialog
        open={confirm === 'reset'}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={t('sifreBaslik', { ad: name })}
        description={email ? t('sifreAciklama', { email }) : t('sifreAciklamaAdressiz')}
        confirmLabel={t('baglantiGonder')}
        onConfirm={() => run(() => resetMemberPassword(userId))}
      />
      <ConfirmDialog
        open={confirm === 'mfa'}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={t('ikiAdimBaslik', { ad: name })}
        description={t('ikiAdimAciklama')}
        confirmLabel={t('sifirla')}
        destructive
        onConfirm={() => run(() => resetMemberMfa(userId))}
      />
    </>
  );
}

/** Bekleyen ekip daveti: yeniden gönder (yeni bağlantı) / iptal et */
export function InviteActions({ inviteId, email, canResend }: { inviteId: string; email: string; canResend: boolean }) {
  const t = useT(UYE_FORMU);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {canResend && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await resendPendingInvite(inviteId);
              if (!res.ok) toast.error(res.error);
              else toast.success(t('davetYenidenGitti', { email }));
              router.refresh();
            })
          }
        >
          <Mail /> {t('yenidenGonder')}
        </Button>
      )}
      <Button size="sm" variant="outline" disabled={pending} onClick={() => setConfirm(true)}>
        {t('iptalEt')}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('davetIptalBaslik')}
        description={t('davetIptalAciklama', { email })}
        confirmLabel={t('davetiIptalEt')}
        cancelLabel={t('davetVazgec')}
        destructive
        onConfirm={async () => {
          const res = await revokePendingInvite(inviteId);
          if (!res.ok) toast.error(res.error);
          else toast.success(t('davetIptalEdildi'));
          router.refresh();
        }}
      />
    </div>
  );
}
