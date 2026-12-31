'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { addRefund, correctRefund } from '@/app/actions/billing';
import { reachServer } from '@/components/common/reach-server';
import { focusPaymentField, NO_PERSONAL_DATA, type PaymentFieldErrors } from '@/components/platform/extension-payment-fields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldHint, Input } from '@/components/ui/form-controls';
import { toast } from '@/components/ui/toast';
import { formatDate, formatDateTime } from '@/lib/format';
import { amountInput, MAX_CORRECTION_REASON, MAX_DOCUMENT_NO, normalizeCorrectionReason, parseTurkishAmount } from '@/modules/billing/extension-payment';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { EMPTY_REFUND, parseRefund, refundErrorField, refundableAmount, type RefundChain, type RefundInput, type RefundRecord } from '@/modules/billing/refund';

const describe = (r: RefundRecord) =>
  r.voided ? 'Geçersiz sayıldı (iade yapılmadı)' : [`İade: ${amountInput(r.amount)} TL (KDV dahil)`, r.refunded_on && `iade tarihi ${formatDate(r.refunded_on)}`, r.document_no && `belge no ${r.document_no}`].filter(Boolean).join(' · ');

/**
 * Konsol: havaleyle ödenmiş uzatmanın iadeleri. Kayıt değişmez ve silinmez; "İadeyi düzelt" ayrı kayıt ekler ya da iadeyi geçersiz sayar.
 * İade dönemi değiştirmez; toplamın ödemeyi aşmaması veritabanında denetlenir, buradaki kalan tutar yalnız yardımcıdır.
 */
export function RefundRecords({ eventId, paidAmount, paidOn, refunds }: { eventId: string; paidAmount: number | null; paidOn: string | null; refunds: RefundChain[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const left = refundableAmount(paidAmount, refunds);
  const toggle = (id: string) => setOpen(open === id ? null : id);
  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3" data-testid="refunds">
      {refunds.map((r) => (
        <div key={r.refundId} data-refund={r.refundId}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 break-words font-semibold" data-testid="refund-current">
              {describe(r.current)}
              {r.current.seq > 0 && (
                <Badge variant="warning" className="ml-2">
                  Düzeltildi
                </Badge>
              )}
            </p>
            <Button type="button" variant="outline" size="sm" aria-expanded={open === r.refundId} onClick={() => toggle(r.refundId)}>
              {open === r.refundId ? 'Vazgeç' : 'İadeyi düzelt'}
            </Button>
          </div>
          <ol className="mt-1 space-y-1.5 text-[13px] text-muted-foreground" data-testid="refund-chain">
            {r.chain.map((x) => (
              <li key={x.seq} className="break-words">
                <span className="font-semibold text-foreground/85">{x.seq === 0 ? 'Özgün kayıt' : `${x.seq}. düzeltme`}</span>
                {r.chain.length > 1 && <span>: {describe(x)}</span>}
                <span className="block">
                  {x.created_by_name ?? 'Hesabı silinmiş yönetici'} · {formatDateTime(x.created_at)}
                </span>
                {x.reason && <span className="block">Neden: {x.reason}</span>}
              </li>
            ))}
          </ol>
          {open === r.refundId && <RefundForm key={r.current.seq} eventId={eventId} paidOn={paidOn} left={refundableAmount(paidAmount, refunds.filter((x) => x !== r))} current={r.current} onDone={() => setOpen(null)} />}
        </div>
      ))}
      {paidAmount !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
          <span data-testid="refund-left">{left > 0 ? `İade edilebilecek en çok tutar: ${amountInput(left)} TL` : 'Ödemenin tamamı iade edildi.'}</span>
          {left > 0 && (
            <Button type="button" variant="outline" size="sm" aria-expanded={open === 'new'} onClick={() => toggle('new')}>
              {open === 'new' ? 'Vazgeç' : 'İade ekle'}
            </Button>
          )}
        </div>
      )}
      {open === 'new' && left > 0 && <RefundForm eventId={eventId} paidOn={paidOn} left={left} current={null} onDone={() => setOpen(null)} />}
    </div>
  );
}

function RefundForm({ eventId, paidOn, left, current, onDone }: { eventId: string; paidOn: string | null; left: number; current: RefundRecord | null; onDone: () => void }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const id = `refund-${current?.refund_id ?? eventId}`;
  // Aynı formun iki kez gönderilmesi ikinci bir iade yazmaz: kimlik form açılınca bir kez üretilir
  const [refundId] = useState(() => current?.refund_id ?? crypto.randomUUID());
  const [value, setValue] = useState<RefundInput>(() => (current && !current.voided ? { amount: amountInput(current.amount), refundedOn: current.refunded_on ?? '', documentNo: current.document_no ?? '' } : EMPTY_REFUND));
  const [voided, setVoided] = useState(false);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<PaymentFieldErrors>({});
  const [pending, setPending] = useState(false);
  const amount = value.amount.trim() ? parseTurkishAmount(value.amount) : null;
  const described = (field: 'amount' | 'paidOn') => `${id}-${field}-${errors[field] ? 'error' : 'hint'}`;

  function reject(code: string, message: string) {
    const field = refundErrorField(code);
    if (field && !(voided && field !== 'reason')) {
      setErrors({ [field]: message });
      focusPaymentField(id, field);
    } else toast.error(message);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    if (!voided) {
      const p = parseRefund(value);
      if (!p.ok) return reject(p.code, p.error);
    }
    if (current) {
      const r = normalizeCorrectionReason(reason);
      if (!r.ok) return reject(r.code, r.error);
    }
    setPending(true);
    const res = await reachServer(() => (current ? correctRefund(refundId, current.seq, voided ? null : value, reason) : addRefund(eventId, refundId, value)));
    setPending(false);
    if (!res.ok) {
      reject(res.code ?? '', res.error);
      if (['correction_conflict', 'refund_duplicate', 'refund_exceeds_payment', 'refund_not_transfer'].includes(res.code ?? '')) startTransition(() => router.refresh());
      return;
    }
    toast.success(res.message ?? 'İade kaydedildi.');
    onDone();
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-surface-muted p-4 sm:grid-cols-2" data-testid="refund-form">
      <p className="text-[13px] text-muted-foreground sm:col-span-2">
        {current ? 'Özgün kayıt silinmez ve değişmez; düzeltme adınız ve saatiyle ayrıca eklenir. ' : 'Parayı bankadan gönderdikten sonra kaydedin; buradan ödeme yapılmaz. '}
        <strong className="text-foreground">İade kaydı abonelik dönemini değiştirmez;</strong> dönemi de kısaltmak gerekiyorsa &quot;Plan ve abonelik&quot; bölümünden ayrıca yapın.
      </p>
      {current && !current.voided && (
        <label className="flex cursor-pointer items-start gap-3 text-[13.5px] sm:col-span-2">
          <input type="checkbox" checked={voided} onChange={(e) => setVoided(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <span>Bu iade yapılmadı ya da başka bir ödemeye aitti: kaydı geçersiz say.</span>
        </label>
      )}
      {!voided && (
        <>
          <Field
            label="İade tutarı, KDV dahil (TL)"
            htmlFor={`${id}-amount`}
            required
            error={errors.amount}
            hint={amount?.ok ? `Kaydedilecek tutar: ${amountInput(Number(amount.value))} TL` : `Örn. 1.250,50. En çok ${amountInput(left)} TL.`}
          >
            <Input id={`${id}-amount`} inputMode="decimal" autoComplete="off" maxLength={20} required aria-invalid={Boolean(errors.amount)} aria-describedby={described('amount')} value={value.amount} onChange={(e) => setValue({ ...value, amount: e.target.value })} />
          </Field>
          <Field label="İade tarihi" htmlFor={`${id}-paidOn`} required error={errors.paidOn} hint="Paranın gönderildiği gün.">
            <Input
              id={`${id}-paidOn`}
              type="date"
              min={paidOn ?? undefined}
              max={istanbulDay(new Date())}
              required
              aria-invalid={Boolean(errors.paidOn)}
              aria-describedby={described('paidOn')}
              value={value.refundedOn}
              onChange={(e) => setValue({ ...value, refundedOn: e.target.value })}
            />
          </Field>
          <Field label="Dekont ya da belge numarası" htmlFor={`${id}-documentNo`} optional error={errors.documentNo} className="sm:col-span-2">
            <Input
              id={`${id}-documentNo`}
              autoComplete="off"
              maxLength={MAX_DOCUMENT_NO}
              aria-invalid={Boolean(errors.documentNo)}
              aria-describedby={[errors.documentNo && `${id}-documentNo-error`, `${id}-documentNo-privacy`].filter(Boolean).join(' ')}
              value={value.documentNo}
              onChange={(e) => setValue({ ...value, documentNo: e.target.value })}
            />
            <FieldHint id={`${id}-documentNo-privacy`}>{NO_PERSONAL_DATA}</FieldHint>
          </Field>
        </>
      )}
      {current && (
        <Field label="Düzeltmenin nedeni" htmlFor={`${id}-reason`} required error={errors.reason} className="sm:col-span-2">
          <Input
            id={`${id}-reason`}
            autoComplete="off"
            maxLength={MAX_CORRECTION_REASON}
            required
            aria-invalid={Boolean(errors.reason)}
            aria-describedby={[errors.reason && `${id}-reason-error`, `${id}-reason-privacy`].filter(Boolean).join(' ')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <FieldHint id={`${id}-reason-privacy`}>Örn. tutar yanlış yazıldı. {NO_PERSONAL_DATA}</FieldHint>
        </Field>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          {current ? 'İade düzeltmesini ekle' : 'İadeyi kaydet'}
        </Button>
      </div>
    </form>
  );
}
