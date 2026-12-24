'use client';

import { useT } from '#i18n';
import { FATURA_BILGISI } from '@/i18n/tr/panel/fatura-bilgisi';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { saveBillingProfile } from '@/app/actions/billing';
import { TAX_KINDS, type TaxKind } from '@/modules/billing/billing-profile';

export interface BillingProfileInitial {
  legal_name: string;
  tax_kind: TaxKind;
  /** VKN açık gelir; TCKN tarayıcıya HİÇ gönderilmez (boş), yalnız maskeli hali gösterilir */
  tax_number: string;
  maskedTaxNumber: string;
  tax_office: string;
  city: string;
  district: string;
  address_line: string;
  billing_email: string;
}

const FIELDS = ['legal_name', 'tax_kind', 'tax_number', 'tax_office', 'city', 'district', 'address_line', 'billing_email'] as const;
type FieldName = (typeof FIELDS)[number];

/**
 * P6-2 · Fatura bilgisi formu (yalnız billing.manage). KVKK için en az alan; kart vb. yok. Doğrulama sunucuda zod ile
 * (VKN 10 / TCKN 11 hane biçim denetimi) ve veritabanında ayrıca yapılır.
 */
export function BillingProfileForm({ initial, exists }: { initial: BillingProfileInitial; exists: boolean }) {
  const t = useT(FATURA_BILGISI);
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const set = (k: FieldName) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const keepsStored = exists && !!initial.maskedTaxNumber && values.tax_kind === initial.tax_kind;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setErrors({});
    const res = await saveBillingProfile({
      legal_name: values.legal_name,
      tax_kind: values.tax_kind,
      tax_number: values.tax_number,
      tax_office: values.tax_office,
      city: values.city,
      district: values.district,
      address_line: values.address_line,
      billing_email: values.billing_email,
    });
    setPending(false);
    if (!res.ok) {
      const next: Partial<Record<FieldName, string>> = {};
      for (const k of FIELDS) if (res.fieldErrors?.[k]?.[0]) next[k] = res.fieldErrors[k][0];
      setErrors(next);
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? t('kaydedildi'));
    if (values.tax_kind === 'tckn') setValues((v) => ({ ...v, tax_number: '' }));
    router.refresh();
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="billing-profile-form">
      <Field label={t('alan.legal_name')} htmlFor="bp-legal" error={errors.legal_name} required className="sm:col-span-2">
        <Input id="bp-legal" value={values.legal_name} onChange={set('legal_name')} maxLength={200} autoComplete="organization" />
      </Field>
      <Field label={t('numaraTuru')} htmlFor="bp-kind" error={errors.tax_kind} required>
        <Select id="bp-kind" value={values.tax_kind} onChange={set('tax_kind')}>
          {TAX_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`tur.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={t(`turKisa.${values.tax_kind}`)}
        htmlFor="bp-number"
        error={errors.tax_number}
        required={!keepsStored}
        hint={keepsStored ? t('kayitli', { numara: initial.maskedTaxNumber }) : values.tax_kind === 'tckn' ? t('tcknIpucu') : t('vknIpucu')}
      >
        <Input id="bp-number" value={values.tax_number} onChange={set('tax_number')} inputMode="numeric" maxLength={14} autoComplete="off" />
      </Field>
      <Field label={t('alan.tax_office')} htmlFor="bp-office" error={errors.tax_office} optional>
        <Input id="bp-office" value={values.tax_office} onChange={set('tax_office')} maxLength={100} />
      </Field>
      <Field label={t('alan.billing_email')} htmlFor="bp-email" error={errors.billing_email} required>
        <Input id="bp-email" type="email" value={values.billing_email} onChange={set('billing_email')} maxLength={254} autoComplete="email" />
      </Field>
      <Field label={t('alan.city')} htmlFor="bp-city" error={errors.city} optional>
        <Input id="bp-city" value={values.city} onChange={set('city')} maxLength={80} autoComplete="address-level1" />
      </Field>
      <Field label={t('alan.district')} htmlFor="bp-district" error={errors.district} optional>
        <Input id="bp-district" value={values.district} onChange={set('district')} maxLength={80} autoComplete="address-level2" />
      </Field>
      <Field label={t('alan.address_line')} htmlFor="bp-address" error={errors.address_line} required className="sm:col-span-2">
        <Input id="bp-address" value={values.address_line} onChange={set('address_line')} maxLength={300} autoComplete="street-address" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={pending}>
          <Save aria-hidden /> {t('kaydet')}
        </Button>
      </div>
    </form>
  );
}
