'use client';

import { useT } from '#i18n';
import { OFIS_FORMLARI } from '@/i18n/tr/konsol/ofis-formlari';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AlertTriangle, CalendarPlus } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form-controls';
import { extendSubscription } from '@/app/actions/billing';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { EXTENSION_PRESETS, MAX_EXTENSION_NOTE, extensionEndFromDay, extensionError, presetExtensionDay } from '@/modules/billing/manual-extension';

/**
 * P6-2 · Konsol: elle dönem uzatma (havale / EFT). Ödeme alınmaz; yalnız dönem sonu ileri alınır. Asıl denetim
 * veritabanındadır (aal2 süper yönetici, sunucuda olay kimliği, yalnız ileri tarih, en çok 400 gün, askıdaki ofis reddedilir).
 * `pastCancelledLabel`: aboneliğin geçmiş tarihli iptal kaydı (biçimlenmiş gün); uzatma bu kaydı kaldırır, açıkça uyarılır.
 */
export function ExtensionForm({
  orgId,
  currentEnd,
  canExtend,
  aal2,
  pastCancelledLabel = null,
}: {
  orgId: string;
  currentEnd: string | null;
  canExtend: boolean;
  aal2: boolean;
  pastCancelledLabel?: string | null;
}) {
  const t = useT(OFIS_FORMLARI);
  const kural = useT(ABONELIK_KURALI);
  const router = useRouter();
  const current = currentEnd ? new Date(currentEnd) : null;
  const [day, setDay] = useState(() => presetExtensionDay(current, 1));
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!canExtend) {
    return <p className="text-[13px] text-muted-foreground">{t('uzatAbonelikYok')}</p>;
  }
  if (!aal2) {
    return <p className="text-[13px] text-muted-foreground">{t('uzatIkiAdim')}</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = extensionError(extensionEndFromDay(day), current, undefined, kural);
    if (invalid) return void setError(invalid);
    setError(null);
    setNotice(null);
    setPending(true);
    const res = await extendSubscription(orgId, day, note);
    setPending(false);
    if (!res.ok) {
      setError(res.fieldErrors?.period_end?.[0] ?? null);
      return void toast.error(res.error);
    }
    // Uzatma uygulandı ama abonelik hâlâ gecikmede (uzatmadan sonra tarihli başarısız ödeme): başarı gibi gösterilmez
    if (res.data.status === 'past_due') {
      setNotice(res.message ?? t('uzatGecikmede'));
      toast.warning(res.message ?? t('uzatGecikmede'));
    } else {
      toast.success(res.message ?? t('uzatildi'));
    }
    setNote('');
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" data-testid="extension-form">
      {pastCancelledLabel && (
        <p role="alert" data-testid="extension-cancel-warning" className="flex gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-[13px] text-foreground sm:col-span-2">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            {t('iptalKaydi', { tarih: pastCancelledLabel })}
          </span>
        </p>
      )}
      <Field label={t('yeniDonemSonu')} htmlFor={`ext-${orgId}`} error={error} hint={t('yeniDonemIpucu')}>
        <Input id={`ext-${orgId}`} type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      </Field>
      <div className="flex gap-2">
        {EXTENSION_PRESETS.map((p) => (
          <Button key={p.months} type="button" variant="outline" size="sm" onClick={() => setDay(presetExtensionDay(current, p.months))}>
            {kural(p.months === 1 ? 'hazir.1m' : 'hazir.1y')}
          </Button>
        ))}
      </div>
      <Field label={t('not')} htmlFor={`ext-note-${orgId}`} optional className="sm:col-span-2" hint={t('uzatNotIpucu')}>
        <Textarea id={`ext-note-${orgId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_EXTENSION_NOTE} rows={2} />
      </Field>
      {notice && (
        <p role="status" data-testid="extension-notice" className="text-[13px] font-medium text-warning sm:col-span-2">
          {notice}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          <CalendarPlus aria-hidden /> {t('donemiUzat')}
        </Button>
      </div>
    </form>
  );
}
