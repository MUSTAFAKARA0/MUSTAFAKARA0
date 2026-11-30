'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { submitKarayLead, type KarayLeadState } from '@/app/actions/karay';

/** Etiket + alan + ipucu + hata: hata ve ipucu alana aria-describedby ile bağlanır */
function Field({ label, htmlFor, error, hint, required, optional, className, children }: { label: ReactNode; htmlFor: string; error?: string | null; hint?: ReactNode; required?: boolean; optional?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={['ky-f', className].filter(Boolean).join(' ')}>
      <label htmlFor={htmlFor}>
        {label}
        {required && (
          <span aria-hidden className="ky-req">
            {' '}
            *
          </span>
        )}
        {optional && <span> (isteğe bağlı)</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${htmlFor}-hint`} className="ky-f__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${htmlFor}-error`} role="alert" className="ky-err">
          {error}
        </p>
      )}
    </div>
  );
}

const describe = (id: string, error?: string | null, hint?: boolean) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

/**
 * KARAY "Bilgi al / Demo talep et" formu. Gönderim KARAY'ın kendi talep kaydına gider; hiçbir emlak ofisinin CRM'ine düşmez.
 * "#demo" bağlantısıyla gelinirse tür "Demo" seçili açılır. Mantık (sunucu eylemi, doğrulama, bot tuzağı, doldurma süresi)
 * değişmedi; yalnızca görünüm D "Gün Işığı" tasarımına geçti.
 */
export function KarayLeadForm() {
  const [state, action, pending] = useActionState<KarayLeadState, FormData>(submitKarayLead, { status: 'idle' });
  const [kind, setKind] = useState<'info' | 'demo'>('info');
  const started = useRef(0);
  const formRef = useRef<HTMLFormElement>(null);
  // Doldurma süresi gönderim anında gizli alana doğrudan yazılır: setState gönderimden
  // önce işlenmeyeceği için FormData eski değeri okurdu.
  const elapsedRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    started.current = Date.now();
    const sync = () => {
      if (window.location.hash === '#demo') setKind('demo');
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  // Hatalı gönderimde form kısa süre sallanır (yalnızca hareket serbestken CSS'te tanımlıdır)
  useEffect(() => {
    const el = formRef.current;
    if (state.status !== 'error' || !el) return;
    el.removeAttribute('data-shake');
    const id = requestAnimationFrame(() => {
      el.setAttribute('data-shake', '');
      // Odak ilk geçersiz alana; alan hatası yoksa (genel uyarı) uyarıya: odak gövdeye düşmez
      (el.querySelector<HTMLElement>('[aria-invalid="true"]') ?? el.querySelector<HTMLElement>('.ky-alert'))?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [state]);
  const v = state.values ?? {};
  const e = state.errors ?? {};

  if (state.status === 'success') {
    return (
      <div role="status" className="ky-ok">
        <svg className="ky-okmark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <circle pathLength={1} cx="32" cy="32" r="28" />
          <path pathLength={1} d="M19 33l9 9 18-20" />
        </svg>
        <h3>{state.message}</h3>
        <p>Bu talep KARAYS ekibine iletilir; herhangi bir emlak ofisiyle paylaşılmaz.</p>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={() => {
        if (elapsedRef.current) elapsedRef.current.value = String(Date.now() - started.current);
      }}
      className="ky-form"
      noValidate
    >
      <fieldset className="ky-kind">
        <legend>Talep türü</legend>
        {(
          [
            ['info', 'Bilgi al'],
            ['demo', 'Demo talep et'],
          ] as const
        ).map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="kind-choice" value={value} checked={kind === value} onChange={() => setKind(value)} />
            {label}
          </label>
        ))}
        {/* Gönderilen değer: form eylemi sonrası React radyo düğmelerini sıfırlar; seçim durumda tutulur */}
        <input type="hidden" name="kind" value={kind} />
      </fieldset>
      <div className="ky-f2">
        <Field label="Ad soyad" htmlFor="k-name" required error={e.fullName}>
          <input id="k-name" name="fullName" autoComplete="name" defaultValue={v.fullName} maxLength={120} aria-invalid={Boolean(e.fullName) || undefined} aria-describedby={describe('k-name', e.fullName)} />
        </Field>
        <Field label="Emlak ofisi" htmlFor="k-company" optional error={e.company}>
          <input id="k-company" name="company" autoComplete="organization" defaultValue={v.company} maxLength={160} aria-describedby={describe('k-company', e.company)} />
        </Field>
        <Field label="E-posta" htmlFor="k-email" error={e.email} hint="E-posta veya telefondan en az biri gerekli.">
          <input id="k-email" name="email" type="email" autoComplete="email" inputMode="email" defaultValue={v.email} maxLength={160} aria-invalid={Boolean(e.email) || undefined} aria-describedby={describe('k-email', e.email, true)} />
        </Field>
        <Field label="Telefon" htmlFor="k-phone" error={e.phone}>
          <input id="k-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" defaultValue={v.phone} maxLength={30} aria-invalid={Boolean(e.phone) || undefined} aria-describedby={describe('k-phone', e.phone)} />
        </Field>
        <Field label="Şehir" htmlFor="k-city" optional error={e.city} className="ky-f--wide">
          <input id="k-city" name="city" autoComplete="address-level1" defaultValue={v.city} maxLength={80} aria-describedby={describe('k-city', e.city)} />
        </Field>
        <Field label="Mesajınız" htmlFor="k-message" optional error={e.message} className="ky-f--wide">
          <textarea id="k-message" name="message" rows={4} defaultValue={v.message} maxLength={3000} placeholder="Ofisinizi ve ihtiyaçlarınızı kısaca anlatın (ör. ilan sayısı, mevcut web siteniz, alan adınız)." aria-describedby={describe('k-message', e.message)} />
        </Field>
      </div>
      {/* Bot tuzağı: görünmez alan */}
      <div aria-hidden className="ky-trap">
        <label htmlFor="k-website">Web sitesi</label>
        <input id="k-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <input ref={elapsedRef} type="hidden" name="elapsed" defaultValue="0" />
      <div className="ky-f ky-chk">
        <input id="k-kvkk" type="checkbox" name="kvkk" defaultChecked={v.kvkk === 'on'} aria-invalid={Boolean(e.kvkk) || undefined} aria-describedby={e.kvkk ? 'k-kvkk-error' : undefined} />
        <label htmlFor="k-kvkk">
          {/* Aydınlatma (bilgilendirme) onayıdır, açık rıza değildir: veriler talebin yanıtlanması için KVKK m.5/2 kapsamında işlenir; rıza/onay dili kullanılmaz. */}
          <span>
            Talebimin yanıtlanması amacıyla kişisel verilerimin işlenmesine ilişkin{' '}
            <Link href="/karay/yasal/kvkk" target="_blank" prefetch={false}>
              Aydınlatma Metni
            </Link>
            &apos;ni okudum.
          </span>
        </label>
        {e.kvkk && (
          <p id="k-kvkk-error" className="ky-err">
            {e.kvkk}
          </p>
        )}
      </div>
      {state.status === 'error' && state.message && (
        <p role="alert" className="ky-alert" tabIndex={-1}>
          {state.message}
        </p>
      )}
      <button type="submit" className="ky-btn ky-btn--pri ky-btn--full" disabled={pending} aria-busy={pending}>
        {pending ? 'Gönderiliyor…' : kind === 'demo' ? 'Demo talebini gönder' : 'Bilgi talebini gönder'}
      </button>
    </form>
  );
}
