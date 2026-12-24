import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { HESAP_MODULLERI } from '@/i18n/panel-moduller';
import { PasswordForm } from '@/components/panel/password-form';
import { ProfileForm } from '@/components/admin/profile-form';
import { MorningDigestToggle } from '@/components/admin/morning-digest-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { removeMyMfa } from '@/app/actions/mfa';
import { PERMISSION_LABELS, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/platform/auth/permissions';
import { requirePageContext } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Hesabım' };

export default async function AccountPage() {
  // G-SEC-11: şifre değişikliği bekleyen kullanıcının açabileceği tek panel sayfası
  const ctx = await requirePageContext('/admin/hesap', { allowPasswordChangePending: true });
  const mfaEnabled = Boolean(ctx.mfa.factorId);
  const mfaLocked = ctx.memberships.some((m) => m.requireAdminMfa && (m.role === 'owner' || m.role === 'admin'));
  // P2-C2: sabah özeti tercihi (varsayılan kapalı; eski şemada bölüm gizli)
  const digest = await ctx.supabase.from('digest_prefs').select('morning_digest').eq('organization_id', ctx.org.id).eq('user_id', ctx.user.id).maybeSingle();
  // Sabah özeti tercihi şifre değişikliği beklerken gizli (eylemi getOrgContext ister; kapı onu reddeder)
  const digestAvailable = !digest.error && !ctx.profile.passwordChangeRequired;
  const digestOn = Boolean(digest.data?.morning_digest);
  return (
    <>
      <AdminPageHeader title="Hesabım" description={ctx.user.email} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          {ctx.profile.passwordChangeRequired && (
            <p role="alert" className="rounded-2xl border border-warning/25 bg-warning-soft px-5 py-3.5 text-sm font-medium text-warning">
              Hesabınız için şifre değişikliği gerekiyor. Panelin diğer bölümlerine geçmeden önce kendinize ait yeni bir şifre belirleyin.
            </p>
          )}
          <Panel id="sifre" title="Şifre değiştir" description="Güçlü ve başka sitelerde kullanmadığınız bir şifre seçin.">
            <div className="max-w-md">
              <PanelSozluk moduller={HESAP_MODULLERI}>
                <PasswordForm />
              </PanelSozluk>
            </div>
          </Panel>
          <Panel
            id="iki-adimli"
            title="İki adımlı doğrulama"
            description="Girişte şifrenize ek olarak telefonunuzdaki doğrulama uygulamasının ürettiği kod istenir. Hesabınız ele geçirilse bile panele erişilemez."
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2.5 text-[14.5px] font-semibold">
                {mfaEnabled ? <ShieldCheck className="size-5 text-success" aria-hidden /> : <ShieldOff className="size-5 text-muted-foreground" aria-hidden />}
                {mfaEnabled ? 'Açık' : 'Kapalı'}
                {mfaLocked && <Badge variant="info">Ofis politikası: zorunlu</Badge>}
              </p>
              {mfaEnabled ? (
                !mfaLocked && (
                  <ActionButton
                    action={removeMyMfa}
                    confirm={{ title: 'İki adımlı doğrulama kapatılsın mı?', description: 'Hesabınız yalnızca şifreyle korunur.', confirmLabel: 'Kapat', destructive: true }}
                  >
                    Kapat
                  </ActionButton>
                )
              ) : (
                <Button asChild size="sm">
                  <Link href="/admin/dogrulama?kurulum=1&next=%2Fadmin%2Fhesap">
                    <ShieldCheck /> Kur
                  </Link>
                </Button>
              )}
            </div>
          </Panel>
          {digestAvailable && (
            <Panel id="bildirim" title="Bildirimler" description={`${ctx.org.name} için e-posta tercihleri. Panel içi bildirimler her zaman açıktır.`}>
              <div className="max-w-xl">
                <MorningDigestToggle initial={digestOn} canEnable={ctx.canUseFeature('notify.morning_digest')} />
              </div>
            </Panel>
          )}
          <Panel title="Kişisel bilgiler">
            <div className="max-w-md">
              <ProfileForm fullName={ctx.profile.fullName ?? ''} />
            </div>
          </Panel>
        </div>
        <Panel title="Rolünüz ve yetkileriniz" description={ctx.org.name}>
          <p className="flex items-center gap-2">
            <Badge variant="primary-soft">{ROLE_LABELS[ctx.role]}</Badge>
            <span className="text-[13px] text-muted-foreground">{ROLE_DESCRIPTIONS[ctx.role]}</span>
          </p>
          <ul className="mt-4 space-y-1.5 text-[13.5px]">
            {[...ctx.permissions].map((p) => (
              <li key={p} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-success" aria-hidden /> {PERMISSION_LABELS[p]}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
