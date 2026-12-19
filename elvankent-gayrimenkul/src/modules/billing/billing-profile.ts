/**
 * P6-2 · Ofis fatura bilgisi (org_billing_profiles, bekleyen migration PP). KVKK için EN AZ veri: ünvan / ad soyad,
 * VKN ya da TCKN, vergi dairesi, il / ilçe / açık adres, fatura e-postası. Kart, doğum tarihi, telefon gibi alanlar YOKTUR
 * (şema fazladan alanı atar). Kurum kimliği şemada yoktur: oturumdan gelir.
 *
 * VKN / TCKN denetimi yalnız BİÇİM denetimidir (kimlik doğrulaması değildir): VKN 10 hane; TCKN 11 hane, 0 ile başlamaz ve
 * iki sağlama hanesi tutar. Veritabanı kısıtları aynı uzunluk ve biçimi ayrıca uygular.
 * TCKN şahıs işletmesinde kişisel veridir: arayüzde maskeli gösterilir ve tarayıcıya hiç gönderilmez; boş bırakılırsa
 * aynı türdeki kayıtlı numara korunur.
 */
import { z } from 'zod';
import { BIDI_CONTROL_MESSAGE, hasBidiControl, singleLine } from '@/lib/single-line';

export const TAX_KINDS = ['vkn', 'tckn'] as const;
export type TaxKind = (typeof TAX_KINDS)[number];

export const TAX_KIND_LABELS: Record<TaxKind, string> = {
  vkn: 'Vergi kimlik numarası (VKN, şirket)',
  tckn: 'T.C. kimlik numarası (şahıs işletmesi)',
};

export function isValidVkn(value: string): boolean {
  return /^[0-9]{10}$/.test(value);
}

export function isValidTckn(value: string): boolean {
  if (!/^[1-9][0-9]{10}$/.test(value)) return false;
  const d = [...value].map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const tenth = (((odd * 7 - even) % 10) + 10) % 10;
  if (tenth !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

const text = (label: string, min: number, max: number) =>
  z
    .string({ error: `${label} zorunludur.` })
    .max(max * 2, { error: `${label} en fazla ${max} karakter olabilir.` })
    .transform(singleLine)
    .pipe(
      z
        .string()
        .min(min, { error: `${label} en az ${min} karakter olmalıdır.` })
        .max(max, { error: `${label} en fazla ${max} karakter olabilir.` })
        .refine((v) => !hasBidiControl(v), { error: `${label} ${BIDI_CONTROL_MESSAGE}` }),
    );

const optionalText = (label: string, min: number, max: number) =>
  z
    .string()
    .max(max * 2, { error: `${label} en fazla ${max} karakter olabilir.` })
    .nullable()
    .optional()
    .transform((v) => singleLine(v ?? ''))
    .pipe(
      z
        .string()
        .refine((v) => v === '' || v.length >= min, { error: `${label} en az ${min} karakter olmalıdır.` })
        .refine((v) => v.length <= max, { error: `${label} en fazla ${max} karakter olabilir.` })
        .refine((v) => !hasBidiControl(v), { error: `${label} ${BIDI_CONTROL_MESSAGE}` })
        .transform((v) => (v === '' ? null : v)),
    );

/** Boş vergi numarası: "kayıtlı numarayı koru" (yalnız aynı türde; resolveTaxNumber). */
export const billingProfileSchema = z
  .object({
    legal_name: text('Ünvan / ad soyad', 2, 200),
    tax_kind: z.enum(TAX_KINDS, { error: 'Vergi numarası türünü seçin.' }),
    tax_number: z
      .string()
      .max(40)
      .optional()
      .transform((v) => (v ?? '').replace(/[\s.-]/g, '')),
    tax_office: optionalText('Vergi dairesi', 2, 100),
    city: optionalText('İl', 2, 80),
    district: optionalText('İlçe', 2, 80),
    address_line: text('Açık adres', 5, 300),
    billing_email: z
      .string({ error: 'Fatura e-postası zorunludur.' })
      .trim()
      .toLowerCase()
      .max(254, { error: 'E-posta en fazla 254 karakter olabilir.' })
      .refine((v) => z.email().safeParse(v).success && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), { error: 'Geçerli bir e-posta adresi girin.' }),
  })
  .superRefine((v, ctx) => {
    if (v.tax_number === '') return;
    if (v.tax_kind === 'vkn' && !isValidVkn(v.tax_number)) {
      ctx.addIssue({ code: 'custom', path: ['tax_number'], message: 'VKN 10 haneli olmalıdır.' });
    }
    if (v.tax_kind === 'tckn' && !isValidTckn(v.tax_number)) {
      ctx.addIssue({ code: 'custom', path: ['tax_number'], message: 'TCKN 11 haneli olmalı ve biçimi geçerli olmalıdır.' });
    }
  });

export type BillingProfileInput = z.input<typeof billingProfileSchema>;
export type BillingProfile = z.output<typeof billingProfileSchema>;

/** TCKN maskeli (ilk 2 + son 2 hane); VKN şirket numarasıdır, açık gösterilir. */
export function maskTaxNumber(kind: TaxKind | string | null | undefined, value: string | null | undefined): string {
  if (!value) return '';
  if (kind !== 'tckn') return value;
  return `${value.slice(0, 2)}${'•'.repeat(Math.max(value.length - 4, 0))}${value.slice(-2)}`;
}

/** Kaydedilecek numara: girilen; boşsa yalnız aynı türdeki kayıtlı numara; aksi hâlde null (zorunlu alan hatası). */
export function resolveTaxNumber(
  input: { tax_kind: TaxKind; tax_number: string },
  existing: { tax_kind: string; tax_number: string } | null,
): string | null {
  if (input.tax_number) return input.tax_number;
  if (existing && existing.tax_kind === input.tax_kind && existing.tax_number) return existing.tax_number;
  return null;
}
