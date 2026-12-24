import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { HESABIM } from '@/i18n/tr/panel/hesabim';
import Link from '@/components/common/intent-link';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AYAR_FORMU_MODULLERI, HESAP_MODULLERI } from '@/i18n/panel-moduller';
import { PasswordForm } from '@/components/panel/password-form';
import { ProfileForm } from '@/components/admin/profile-form';
import { MorningDigestToggle } from '@/components/admin/morning-digest-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { removeMyMfa } from '@/app/actions/mfa';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { YETKILER } from '@/i18n/tr/panel/yetkiler';
import { requirePageContext } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(HESABIM, 'baslik');

export default async function AccountPage() {
  const t = await panelT(HESABIM);
  const [tRol, tYetki] = [await panelT(ROLLER), await panelT(YETKILER)];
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
      <AdminPageHeader title={t('baslik')} description={ctx.user.email} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          {ctx.profile.passwordChangeRequired && (
            <p role="alert" className="rounded-2xl border border-warning/25 bg-warning-soft px-5 py-3.5 text-sm font-medium text-warning">
              {t('sifreGerekli')}
            </p>
          )}
          <Panel id="sifre" title={t('sifreDegistir')} description={t('sifreAciklama')}>
            <div className="max-w-md">
              <PanelSozluk moduller={HESAP_MODULLERI}>
                <PasswordForm />
              </PanelSozluk>
            </div>
          </Panel>
          <Panel
            id="iki-adimli"
            title={t('ikiAdim')}
            description={t('ikiAdimAciklama')}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2.5 text-[14.5px] font-semibold">
                {mfaEnabled ? <ShieldCheck className="size-5 text-success" aria-hidden /> : <ShieldOff className="size-5 text-muted-foreground" aria-hidden />}
                {mfaEnabled ? t('acik') : t('kapali')}
                {mfaLocked && <Badge variant="info">{t('zorunlu')}</Badge>}
              </p>
              {mfaEnabled ? (
                !mfaLocked && (
                  <ActionButton
                    action={removeMyMfa}
                    confirm={{ title: t('kapatBaslik'), description: t('kapatAciklama'), confirmLabel: t('kapat'), destructive: true }}
                  >
                    {t('kapat')}
                  </ActionButton>
                )
              ) : (
                <Button asChild size="sm">
                  <Link href="/admin/dogrulama?kurulum=1&next=%2Fadmin%2Fhesap">
                    <ShieldCheck /> {t('kur')}
                  </Link>
                </Button>
              )}
            </div>
          </Panel>
          {digestAvailable && (
            <Panel id="bildirim" title={t('bildirimler')} description={t('bildirimlerAciklama', { ofis: ctx.org.name })}>
              <div className="max-w-xl">
                <PanelSozluk moduller={AYAR_FORMU_MODULLERI}>
                  <MorningDigestToggle initial={digestOn} canEnable={ctx.canUseFeature('notify.morning_digest')} />
                </PanelSozluk>
              </div>
            </Panel>
          )}
          <Panel title={t('kisisel')}>
            <div className="max-w-md">
              <PanelSozluk moduller={AYAR_FORMU_MODULLERI}>
                <ProfileForm fullName={ctx.profile.fullName ?? ''} />
              </PanelSozluk>
            </div>
          </Panel>
        </div>
        <Panel title={t('rolunuz')} description={ctx.org.name}>
          <p className="flex items-center gap-2">
            <Badge variant="primary-soft">{tRol(`rol.${ctx.role}`)}</Badge>
            <span className="text-[13px] text-muted-foreground">{tRol(`rolAciklama.${ctx.role}`)}</span>
          </p>
          <ul className="mt-4 space-y-1.5 text-[13.5px]">
            {[...ctx.permissions].map((p) => (
              <li key={p} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-success" aria-hidden /> {tYetki(`yetki.${p}`)}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
