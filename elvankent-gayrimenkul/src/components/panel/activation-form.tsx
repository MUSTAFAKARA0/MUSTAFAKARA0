'use client';

import { useActionState, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import Link from '@/components/common/intent-link';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { activateInvitation, inspectInvitation, type ActivationState, type InvitationPreview } from '@/app/actions/invitation';

/** Bağlantının #t= parçasındaki token; okunduktan sonra adres çubuğundan silinir */
function readToken(): string | null {
  const match = /(?:^#|&)t=([A-Za-z0-9_-]+)/.exec(window.location.hash);
  if (match) window.history.replaceState(null, '', window.location.pathname);
  return match?.[1] ?? null;
}

/** Bu tarayıcıda başka hesabın oturumu açıksa: kabul edince oturum değişir, önce onay alınır (sunucu da denetler) */
function SwitchNotice({ email }: { email: string | undefined }) {
  if (email === undefined) return null;
  return (
    <label className="flex items-start gap-3 rounded-2xl border border-border px-4 py-3 text-[13px] leading-relaxed" data-testid="switch-account">
      <input type="checkbox" name="switch_account" value="1" required className="mt-1 size-4 shrink-0 accent-primary" />
      <span>
        Bu tarayıcıda {email ? <span className="font-semibold break-all">{email}</span> : 'başka bir hesabın'} oturumu açık. Daveti kabul edince bu oturumdan davetin hesabına geçilmesini onaylıyorum.
      </span>
    </label>
  );
}

export function ActivationForm() {
  const [token, setToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [state, action, pending] = useActionState<ActivationState, FormData>(activateInvitation, {});
  const [show, setShow] = useState(false);
  const [memberPassword, setMemberPassword] = useState('');
  // Sunucu onay istediyse kutu sonraki yanıtlarda da (şifre hatası, kod adımı) durur
  const [asked, setAsked] = useState<string | undefined>(undefined);
  if (state.sessionEmail !== undefined && state.sessionEmail !== asked) setAsked(state.sessionEmail);

  useEffect(() => {
    const value = readToken();
    let cancelled = false;
    void inspectInvitation(value).then((res) => {
      if (cancelled) return;
      setToken(value);
      setPreview(res);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!preview) {
    return (
      <p className="text-center text-sm text-muted-foreground" role="status">
        Davet kontrol ediliyor…
      </p>
    );
  }

  if (state.declined) {
    return (
      <div className="text-center text-sm leading-relaxed text-muted-foreground" data-testid="invitation-declined">
        <p role="status">Daveti reddettiniz. Ekibe eklenmediniz; bu bağlantı artık kullanılamaz.</p>
      </div>
    );
  }

  if (!preview.ok || state.invalid) {
    return (
      <div className="text-center text-sm leading-relaxed text-muted-foreground" data-testid="invitation-invalid">
        <p role="alert">{preview.ok ? state.error : preview.error}</p>
        <Link href="/admin/giris" className="mt-4 inline-block font-semibold text-primary-ink hover:underline">
          Giriş sayfasına git
        </Link>
      </div>
    );
  }

  if (preview.kind === 'member') {
    const signin = preview.mode === 'signin';
    return (
      <form action={action} className="space-y-5" data-testid="activation-form" data-invite-kind="member" data-invite-mode={preview.mode}>
        <input type="hidden" name="token" value={token ?? ''} />
        <div className="rounded-2xl bg-surface-muted px-4 py-3 text-[13.5px]">
          <p className="font-semibold" data-testid="invitation-organization">
            {preview.organization}
          </p>
          <p className="mt-0.5 text-muted-foreground">
            Sizi ekibine <span className="font-semibold text-foreground">{preview.role}</span> olarak davet etti.
          </p>
          <p className="mt-2 font-semibold break-all" data-testid="invitation-email">
            {preview.email}
          </p>
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {signin
            ? 'Bu e-posta ile bir KARAYS hesabınız var. Daveti kabul etmek için hesabınızın mevcut şifresini girin. Kabul etmezseniz ekibe eklenmezsiniz.'
            : 'Daveti kabul etmek için hesabınızın şifresini belirleyin. Kabul etmezseniz hesap açılmaz ve ekibe eklenmezsiniz.'}
        </p>
        <Field label={signin ? 'Şifreniz' : 'Yeni şifre'} htmlFor="password" hint={signin ? undefined : 'En az 10 karakter; harf ve rakam içermeli.'}>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete={signin ? 'current-password' : 'new-password'}
              minLength={signin ? undefined : 10}
              className="pr-11"
              // Kod istendiğinde form yeniden çizilir; girilen şifre korunur
              value={memberPassword}
              onChange={(e) => setMemberPassword(e.target.value)}
            />
            <button
              type="button"
              data-eye
              onClick={() => setShow((v) => !v)}
              className="absolute top-1/2 right-1 -translate-y-1/2 rounded-lg p-2.5 text-muted-foreground hover:text-foreground"
              aria-label={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
            >
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        {signin && state.mfaRequired && (
          <Field label="Doğrulama kodu" htmlFor="code" hint="Hesabınızda iki adımlı doğrulama açık: doğrulayıcı uygulamanızdaki 6 haneli kodu girin.">
            <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" />
          </Field>
        )}
        {!signin && (
          <Field label="Yeni şifre (tekrar)" htmlFor="confirm">
            <Input id="confirm" name="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={10} />
          </Field>
        )}
        <SwitchNotice email={asked ?? preview.sessionEmail} />
        {state.error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
            {state.error}
          </p>
        )}
        <div className="space-y-2.5">
          <Button type="submit" name="intent" value="accept" loading={pending} className="w-full">
            {!pending && <KeyRound />} {signin ? 'Daveti kabul et' : 'Daveti kabul et ve hesabımı etkinleştir'}
          </Button>
          <Button type="submit" name="intent" value="decline" variant="outline" disabled={pending} formNoValidate className="w-full">
            Daveti reddet
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form action={action} className="space-y-5" data-testid="activation-form">
      <input type="hidden" name="token" value={token ?? ''} />
      <div className="rounded-2xl bg-surface-muted px-4 py-3 text-[13.5px]">
        <p className="text-muted-foreground">{preview.organization}</p>
        <p className="mt-0.5 font-semibold break-all" data-testid="invitation-email">
          {preview.email}
        </p>
      </div>
      <Field label="Yeni şifre" htmlFor="password" hint="En az 10 karakter; harf ve rakam içermeli.">
        <div className="relative">
          <Input id="password" name="password" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={10} className="pr-11" />
          <button
            type="button"
            data-eye
            onClick={() => setShow((v) => !v)}
            className="absolute top-1/2 right-1 -translate-y-1/2 rounded-lg p-2.5 text-muted-foreground hover:text-foreground"
            aria-label={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>
      <Field label="Yeni şifre (tekrar)" htmlFor="confirm">
        <Input id="confirm" name="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={10} />
      </Field>
      <SwitchNotice email={asked ?? preview.sessionEmail} />
      {state.error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" loading={pending} className="w-full">
        {!pending && <KeyRound />} Hesabımı etkinleştir
      </Button>
    </form>
  );
}
