'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { correctExtension } from '@/app/actions/billing';
import { reachServer } from '@/components/common/reach-server';
import { ExtensionPaymentFields, focusPaymentField, NO_PERSONAL_DATA, type PaymentFieldErrors } from '@/components/platform/extension-payment-fields';
import { RefundRecords } from '@/components/platform/refund-records';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldHint, Input } from '@/components/ui/form-controls';
import { toast } from '@/components/ui/toast';
import { formatDate, formatDateTime } from '@/lib/format';
import { amountInput, MAX_CORRECTION_REASON, normalizeCorrectionReason, parseExtensionPayment, paymentErrorField, type ExtensionChain, type ExtensionPaymentInput, type ExtensionRecord } from '@/modules/billing/extension-payment';
import { EXTENSION_TYPE_LABELS, parseExtensionType } from '@/modules/billing/manual-extension';
import type { RefundChain } from '@/modules/billing/refund';

function describe(r: ExtensionRecord): string {
  if (r.extension_type !== 'bank_transfer') return EXTENSION_TYPE_LABELS.free.event;
  return [`${EXTENSION_TYPE_LABELS.bank_transfer.event}: ${amountInput(r.amount)} TL (KDV dahil)`, r.paid_on && `ödeme tarihi ${formatDate(r.paid_on)}`, r.document_no && `belge no ${r.document_no}`].filter(Boolean).join(' · ');
}
const written = (r: ExtensionRecord) => `${r.created_by_name ?? 'Hesabı silinmiş yönetici'} · ${formatDateTime(r.created_at)}`;

/**
 * Konsol: elle uzatma kayıtları ve düzeltmeleri. Kayıt değişmez ve silinmez; "Düzelt" yeni bir kayıt ekler, dönemi değiştirmez.
 * Geçerli değer üstte, zincirin tamamı (kim, ne zaman, neden) altındadır. Havalede iadeler de burada; `refunds` null: iade kaydı kapalı.
 */
export function ExtensionRecords({ chains, refunds }: { chains: ExtensionChain[]; refunds: Record<string, RefundChain[]> | null }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="space-y-3" data-testid="extension-records">
      {chains.map((c) => (
        <li key={c.eventId} className="rounded-xl border border-border p-4 text-[13.5px]" data-extension-record={c.eventId}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 break-words font-semibold" data-testid="extension-current">
              {describe(c.current)}
              {c.current.seq > 0 && (
                <Badge variant="warning" className="ml-2">
                  Düzeltildi
                </Badge>
              )}
            </p>
            <Button type="button" variant="outline" size="sm" aria-expanded={open === c.eventId} onClick={() => setOpen(open === c.eventId ? null : c.eventId)}>
              {open === c.eventId ? 'Vazgeç' : 'Düzelt'}
            </Button>
          </div>
          <ol className="mt-2 space-y-2 text-[13px] text-muted-foreground" data-testid="extension-chain">
            {c.chain.map((r) => (
              <li key={r.seq} className="break-words" data-seq={r.seq}>
                <span className="font-semibold text-foreground/85">{r.seq === 0 ? 'Özgün kayıt' : `${r.seq}. düzeltme`}</span>
                {c.chain.length > 1 && <span>: {describe(r)}</span>}
                <span className="block">{written(r)}</span>
                {r.reason && <span className="block">Neden: {r.reason}</span>}
              </li>
            ))}
          </ol>
          {open === c.eventId && <CorrectionForm key={c.current.seq} chain={c} onDone={() => setOpen(null)} />}
          {refunds && (c.current.extension_type === 'bank_transfer' || refunds[c.eventId]) && (
            <RefundRecords eventId={c.eventId} paidAmount={c.current.amount} paidOn={c.current.paid_on} refunds={refunds[c.eventId] ?? []} />
          )}
        </li>
      ))}
    </ul>
  );
}

function CorrectionForm({ chain, onDone }: { chain: ExtensionChain; onDone: () => void }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { current } = chain;
  const id = `fix-${chain.eventId}`;
  const [payment, setPayment] = useState<ExtensionPaymentInput>(() => ({
    type: parseExtensionType(current.extension_type),
    amount: amountInput(current.amount),
    paidOn: current.paid_on ?? '',
    documentNo: current.document_no ?? '',
  }));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<PaymentFieldErrors>({});
  const [pending, setPending] = useState(false);

  function reject(code: string, message: string) {
    const field = paymentErrorField(code);
    if (field) {
      setErrors({ [field]: message });
      focusPaymentField(id, field);
    } else toast.error(message);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    const p = parseExtensionPayment(payment);
    if (!p.ok) return reject(p.code, p.error);
    const r = normalizeCorrectionReason(reason);
    if (!r.ok) return reject(r.code, r.error);
    setPending(true);
    const res = await reachServer(() => correctExtension(chain.eventId, current.seq, payment, reason));
    setPending(false);
    if (!res.ok) {
      reject(res.code ?? '', res.error);
      if (res.code === 'correction_conflict') startTransition(() => router.refresh());
      return;
    }
    toast.success(res.message ?? 'Düzeltme eklendi.');
    onDone();
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2" data-testid="correction-form">
      <p className="text-[13px] text-muted-foreground sm:col-span-2">Doğru değerleri yazın. Özgün kayıt silinmez ve değişmez; düzeltme adınız ve saatiyle ayrıca eklenir. Dönem sonu değişmez.</p>
      <ExtensionPaymentFields id={id} legend="Doğrusu hangisi?" value={payment} errors={errors} onChange={setPayment} />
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
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          Düzeltmeyi ekle
        </Button>
      </div>
    </form>
  );
}
