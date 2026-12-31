'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AlertTriangle, CalendarPlus } from 'lucide-react';
import { reachServer } from '@/components/common/reach-server';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form-controls';
import { extendSubscription } from '@/app/actions/billing';
import { ExtensionPaymentFields, focusPaymentField, type PaymentFieldErrors } from '@/components/platform/extension-payment-fields';
import { EMPTY_PAYMENT, parseExtensionPayment, paymentErrorField, type ExtensionPaymentInput } from '@/modules/billing/extension-payment';
import { EXTENSION_PRESETS, MAX_EXTENSION_NOTE, extensionEndFromDay, extensionError, presetExtensionDay } from '@/modules/billing/manual-extension';

/**
 * P6-2 · Konsol: elle dönem uzatma (havale / EFT). Ödeme alınmaz; yalnız dönem sonu ileri alınır. Asıl denetim
 * veritabanındadır (aal2 süper yönetici, sunucuda olay kimliği, yalnız ileri tarih, en çok 400 gün, askıdaki ofis reddedilir).
 * `pastCancelledLabel`: aboneliğin geçmiş tarihli iptal kaydı (biçimlenmiş gün); uzatma bu kaydı kaldırır, açıkça uyarılır.
 * Tür (ücretsiz / havaleyle ödendi) önceden seçili gelmez ve seçilmeden gönderilmez; havalede tutar ve ödeme tarihi de zorunludur.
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
  const router = useRouter();
  const current = currentEnd ? new Date(currentEnd) : null;
  const [day, setDay] = useState(() => presetExtensionDay(current, 1));
  const [payment, setPayment] = useState<ExtensionPaymentInput>({ ...EMPTY_PAYMENT, type: null });
  const [paymentErrors, setPaymentErrors] = useState<PaymentFieldErrors>({});
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!canExtend) {
    return <p className="text-[13px] text-muted-foreground">Etkin abonelik yok (süresi bitmiş ya da iptal edilmiş). Önce plan atayın; uzatma yalnız deneme, aktif ya da ödemesi gecikmiş abonelikte yapılır.</p>;
  }
  if (!aal2) {
    return <p className="text-[13px] text-muted-foreground">Dönem uzatma için iki adımlı doğrulanmış (aal2) oturum gerekir.</p>;
  }

  /** Alanı belli olan ret o alanın altında gösterilir ve odak oraya gider */
  function rejectPayment(code: string, message: string): boolean {
    const field = paymentErrorField(code);
    if (!field) return false;
    setPaymentErrors({ [field]: message });
    focusPaymentField(`ext-${orgId}`, field);
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = extensionError(extensionEndFromDay(day), current);
    const p = parseExtensionPayment(payment);
    setError(invalid);
    setPaymentErrors({});
    if (!p.ok) return void rejectPayment(p.code, p.error);
    if (invalid) return;
    setNotice(null);
    setPending(true);
    const res = await reachServer(() => extendSubscription(orgId, day, payment, note));
    setPending(false);
    if (!res.ok) {
      setError(res.fieldErrors?.period_end?.[0] ?? null);
      if (!rejectPayment(res.code ?? '', res.error)) toast.error(res.error);
      return;
    }
    // Uzatma uygulandı ama abonelik hâlâ gecikmede: ekranda kalan bildirimle söylenir
    const overdue = res.data.status === 'past_due' ? (res.message ?? 'Dönem uzatıldı; abonelik hâlâ gecikmede görünüyor.') : null;
    setNotice(overdue);
    if (overdue) toast.warning(overdue);
    else toast.success(res.message ?? 'Dönem uzatıldı.');
    setNote('');
    setPayment(EMPTY_PAYMENT);
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" data-testid="extension-form">
      {pastCancelledLabel && (
        <p role="alert" data-testid="extension-cancel-warning" className="flex gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-[13px] text-foreground sm:col-span-2">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            Bu abonelikte {pastCancelledLabel} tarihli iptal kaydı var; uzatma bu kaydı kaldırır (abonelik dönem sonunda iptal edilmez). Kaldırılan tarih denetim kaydında kalır.
          </span>
        </p>
      )}
      <Field label="Yeni dönem sonu" htmlFor={`ext-${orgId}`} error={error} hint="O günün sonu (İstanbul) kaydedilir. Ödeme alınmaz; yalnız ileri tarih, en çok 400 gün.">
        <Input id={`ext-${orgId}`} type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      </Field>
      <div className="flex gap-2">
        {EXTENSION_PRESETS.map((p) => (
          <Button key={p.months} type="button" variant="outline" size="sm" onClick={() => setDay(presetExtensionDay(current, p.months))}>
            {p.label}
          </Button>
        ))}
      </div>
      <ExtensionPaymentFields id={`ext-${orgId}`} legend="Bu uzatma nasıl yapılıyor?" value={payment} errors={paymentErrors} onChange={setPayment} />
      <Field label="Not" htmlFor={`ext-note-${orgId}`} optional className="sm:col-span-2" hint="Örn. uzatmanın nedeni. KARAYS notlarına eklenir; denetim kaydına yazılmaz. Kişisel veri yazmayın.">
        <Textarea id={`ext-note-${orgId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_EXTENSION_NOTE} rows={2} />
      </Field>
      {notice && (
        <p role="status" data-testid="extension-notice" className="text-[13px] font-medium text-warning sm:col-span-2">
          {notice}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          <CalendarPlus aria-hidden /> Dönemi uzat
        </Button>
      </div>
    </form>
  );
}
