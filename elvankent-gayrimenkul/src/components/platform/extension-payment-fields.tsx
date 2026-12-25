'use client';

import { Field, FieldError, FieldHint, Input } from '@/components/ui/form-controls';
import { amountInput, FIRST_PAID_DAY, MAX_DOCUMENT_NO, parseTurkishAmount, type ExtensionPaymentInput, type PaymentField } from '@/modules/billing/extension-payment';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { EXTENSION_TYPE_LABELS, EXTENSION_TYPES, type ExtensionType } from '@/modules/billing/manual-extension';

export const NO_PERSONAL_DATA = 'Kişisel bilgi yazmayın: IBAN, kart numarası ve gönderenin adı buraya yazılmaz.';
export type PaymentFieldErrors = Partial<Record<PaymentField | 'reason', string>>;

/** Hatalı ilk alana odaklanır; id kuralı aşağıdaki alanlarla aynıdır */
export function focusPaymentField(id: string, field: PaymentField | 'reason') {
  document.getElementById(field === 'type' ? `${id}-type-${EXTENSION_TYPES[0]}` : `${id}-${field}`)?.focus();
}

/**
 * Uzatmanın türü ve havalenin ödeme bilgisi (uzatma ve düzeltme formunun ortak alanları). "Ücretsiz" seçilince tutar, tarih ve numara
 * sorulmaz, yazılmışsa temizlenir. IBAN, kart ve gönderen adı için alan yoktur.
 */
export function ExtensionPaymentFields({
  id,
  legend,
  value,
  errors,
  onChange,
}: {
  id: string;
  legend: string;
  value: ExtensionPaymentInput;
  errors: PaymentFieldErrors;
  onChange: (next: ExtensionPaymentInput) => void;
}) {
  const amount = value.amount.trim() ? parseTurkishAmount(value.amount) : null;
  const choose = (type: ExtensionType) => onChange(type === 'free' ? { type, amount: '', paidOn: '', documentNo: '' } : { ...value, type });
  const described = (field: PaymentField, hint = true) => (errors[field] ? `${id}-${field}-error` : hint ? `${id}-${field}-hint` : undefined);
  return (
    <>
      <fieldset className="sm:col-span-2" aria-describedby={errors.type ? `${id}-type-error` : undefined} data-testid="extension-type">
        <legend className="mb-1.5 text-[13.5px] font-semibold">
          {legend}
          <span className="ml-0.5 text-danger" aria-hidden>
            *
          </span>
        </legend>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {EXTENSION_TYPES.map((t) => (
            <label
              key={t}
              className="flex cursor-pointer gap-3 rounded-xl border border-border p-3.5 transition has-[:checked]:border-primary has-[:checked]:bg-primary-soft/40 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary/15"
            >
              <input
                id={`${id}-type-${t}`}
                type="radio"
                name={`${id}-type`}
                value={t}
                required
                checked={value.type === t}
                onChange={() => choose(t)}
                className="mt-1 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-[14px] font-semibold">{EXTENSION_TYPE_LABELS[t].choice}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{EXTENSION_TYPE_LABELS[t].hint}</span>
              </span>
            </label>
          ))}
        </div>
        <FieldError id={`${id}-type-error`} message={errors.type} />
      </fieldset>
      {value.type === 'bank_transfer' && (
        <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2" data-testid="extension-payment">
          <Field
            label="KDV dahil toplam tutar (TL)"
            htmlFor={`${id}-amount`}
            required
            error={errors.amount}
            hint={amount?.ok ? `Kaydedilecek tutar: ${amountInput(Number(amount.value))} TL` : 'Örn. 1.250,50 (nokta binlik, virgül kuruş)'}
          >
            <Input
              id={`${id}-amount`}
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              required
              aria-invalid={Boolean(errors.amount)}
              aria-describedby={described('amount')}
              value={value.amount}
              onChange={(e) => onChange({ ...value, amount: e.target.value })}
            />
          </Field>
          <Field label="Ödeme tarihi" htmlFor={`${id}-paidOn`} required error={errors.paidOn} hint="Paranın hesaba geçtiği gün.">
            <Input
              id={`${id}-paidOn`}
              type="date"
              min={FIRST_PAID_DAY}
              max={istanbulDay(new Date())}
              required
              aria-invalid={Boolean(errors.paidOn)}
              aria-describedby={described('paidOn')}
              value={value.paidOn}
              onChange={(e) => onChange({ ...value, paidOn: e.target.value })}
            />
          </Field>
          <Field label="Dekont ya da fatura numarası" htmlFor={`${id}-documentNo`} optional error={errors.documentNo} className="sm:col-span-2">
            <Input
              id={`${id}-documentNo`}
              autoComplete="off"
              maxLength={MAX_DOCUMENT_NO}
              aria-invalid={Boolean(errors.documentNo)}
              aria-describedby={[described('documentNo', false), `${id}-documentNo-privacy`].filter(Boolean).join(' ')}
              value={value.documentNo}
              onChange={(e) => onChange({ ...value, documentNo: e.target.value })}
            />
            {/* Hata varken de görünür */}
            <FieldHint id={`${id}-documentNo-privacy`}>{NO_PERSONAL_DATA}</FieldHint>
          </Field>
        </div>
      )}
    </>
  );
}
