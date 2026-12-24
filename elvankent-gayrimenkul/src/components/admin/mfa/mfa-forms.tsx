'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Copy, KeyRound, ShieldCheck } from 'lucide-react';
import { useT } from '#i18n';
import { IKI_ADIM } from '@/i18n/tr/panel/dogrulama';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { confirmMfaEnrollment, startMfaEnrollment, verifyMfaCode, type MfaEnrollment } from '@/app/actions/mfa';

function CodeInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <Input
      id={id}
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]*"
      maxLength={7}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, ''))}
      placeholder="123456"
      className="numeric text-center text-[1.35rem] tracking-[0.3em]"
      autoFocus
    />
  );
}

/** Girişte: doğrulama uygulamasındaki 6 haneli kod */
export function MfaCodeForm({ next }: { next: string }) {
  const t = useT(IKI_ADIM);
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        const res = await verifyMfaCode(code);
        if (!res.ok) {
          setPending(false);
          setError(res.fieldErrors ? Object.values(res.fieldErrors)[0]?.[0] ?? res.error : res.error);
          setCode('');
          return;
        }
        router.replace(next);
        router.refresh();
      }}
    >
      <Field label={t('kod')} htmlFor="mfa-code" error={error} hint={t('kodIpucu')}>
        <CodeInput id="mfa-code" value={code} onChange={setCode} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending} disabled={code.replace(/\s/g, '').length !== 6}>
        <ShieldCheck /> {t('dogrulaDevam')}
      </Button>
    </form>
  );
}

/** Kurulum: QR kodu tarat, ilk kodu gir */
export function MfaEnrollForm({ next, required }: { next: string; required: boolean }) {
  const t = useT(IKI_ADIM);
  const router = useRouter();
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!enrollment) {
    return (
      <div className="space-y-5 text-[14.5px] leading-relaxed">
        {required && (
          <p className="rounded-xl bg-warning-soft p-3 text-[13.5px] text-warning">
            {next.startsWith('/platform')
              ? t('zorunluPlatform')
              : t('zorunlu')}
          </p>
        )}
        <ol className="list-decimal space-y-2 pl-5 text-foreground/90">
          <li>{t('adim1')}</li>
          <li>{t('adim2')}</li>
          <li>{t('adim3')}</li>
        </ol>
        <Button
          size="lg"
          className="w-full"
          loading={pending}
          onClick={async () => {
            setPending(true);
            const res = await startMfaEnrollment();
            setPending(false);
            if (!res.ok) return toast.error(res.error);
            setEnrollment(res.data);
          }}
        >
          <KeyRound /> {t('kurulumaBasla')}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        const res = await confirmMfaEnrollment(enrollment.factorId, code);
        if (!res.ok) {
          setPending(false);
          setError(res.fieldErrors ? Object.values(res.fieldErrors)[0]?.[0] ?? res.error : res.error);
          setCode('');
          return;
        }
        toast.success(res.message ?? t('acildi'));
        router.replace(next);
        router.refresh();
      }}
    >
      <div className="flex flex-col items-center gap-3">
        {/* QR kodu Supabase tarafından SVG (data:) olarak üretilir; dışarıya istek yapılmaz */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={enrollment.qrCode} alt={t('qrKodu')} width={192} height={192} className="size-48 rounded-xl border border-border bg-white p-2" />
        <details className="w-full text-[13px]">
          <summary className="cursor-pointer py-1 text-center font-semibold text-primary">{t('tarayamiyorum')}</summary>
          <p className="mt-2 text-muted-foreground">{t('elleGir')}</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="numeric min-w-0 flex-1 rounded-lg bg-surface-muted px-3 py-2 text-[13px] break-all">{enrollment.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t('anahtariKopyala')}
              onClick={async () => {
                await navigator.clipboard.writeText(enrollment.secret).catch(() => {});
                toast.success(t('kopyalandi'));
              }}
            >
              <Copy />
            </Button>
          </div>
        </details>
      </div>
      <Field label={t('uygulamadakiKod')} htmlFor="mfa-setup-code" error={error}>
        <CodeInput id="mfa-setup-code" value={code} onChange={setCode} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending} disabled={code.replace(/\s/g, '').length !== 6}>
        <ShieldCheck /> {t('kurulumuTamamla')}
      </Button>
    </form>
  );
}
