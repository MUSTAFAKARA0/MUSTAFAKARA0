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
import { etiketHaritasi, trCevirici, type T } from '@/i18n/cekirdek';
import { FATURA_BILGISI } from '@/i18n/tr/panel/fatura-bilgisi';
import { hasBidiControl, singleLine } from '@/lib/single-line';

export const TAX_KINDS = ['vkn', 'tckn'] as const;
export type TaxKind = (typeof TAX_KINDS)[number];

export const TAX_KIND_LABELS: Record<TaxKind, string> = etiketHaritasi(FATURA_BILGISI, 'tur');

type FaturaT = T<typeof FATURA_BILGISI.tr>;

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

const text = (t: FaturaT, alan: string, min: number, max: number) =>
  z
    .string({ error: t('zorunlu', { alan }) })
    .max(max * 2, { error: t('enFazla', { alan, n: max }) })
    .transform(singleLine)
    .pipe(
      z
        .string()
        .min(min, { error: t('enAz', { alan, n: min }) })
        .max(max, { error: t('enFazla', { alan, n: max }) })
        .refine((v) => !hasBidiControl(v), { error: t('yonKarakteri', { alan }) }),
    );

const optionalText = (t: FaturaT, alan: string, min: number, max: number) =>
  z
    .string()
    .max(max * 2, { error: t('enFazla', { alan, n: max }) })
    .nullable()
    .optional()
    .transform((v) => singleLine(v ?? ''))
    .pipe(
      z
        .string()
        .refine((v) => v === '' || v.length >= min, { error: t('enAz', { alan, n: min }) })
        .refine((v) => v.length <= max, { error: t('enFazla', { alan, n: max }) })
        .refine((v) => !hasBidiControl(v), { error: t('yonKarakteri', { alan }) })
        .transform((v) => (v === '' ? null : v)),
    );

/** Boş vergi numarası: "kayıtlı numarayı koru" (yalnız aynı türde; resolveTaxNumber). */
export const faturaSemasi = (t: FaturaT) => z
  .object({
    legal_name: text(t, t('alan.legal_name'), 2, 200),
    tax_kind: z.enum(TAX_KINDS, { error: t('turSecin') }),
    tax_number: z
      .string()
      .max(40)
      .optional()
      .transform((v) => (v ?? '').replace(/[\s.-]/g, '')),
    tax_office: optionalText(t, t('alan.tax_office'), 2, 100),
    city: optionalText(t, t('alan.city'), 2, 80),
    district: optionalText(t, t('alan.district'), 2, 80),
    address_line: text(t, t('alan.address_line'), 5, 300),
    billing_email: z
      .string({ error: t('zorunlu', { alan: t('alan.billing_email') }) })
      .trim()
      .toLowerCase()
      .max(254, { error: t('epostaUzun') })
      .refine((v) => z.email().safeParse(v).success && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), { error: t('epostaGecersiz') }),
  })
  .superRefine((v, ctx) => {
    if (v.tax_number === '') return;
    if (v.tax_kind === 'vkn' && !isValidVkn(v.tax_number)) {
      ctx.addIssue({ code: 'custom', path: ['tax_number'], message: t('vknHane') });
    }
    if (v.tax_kind === 'tckn' && !isValidTckn(v.tax_number)) {
      ctx.addIssue({ code: 'custom', path: ['tax_number'], message: t('tcknHane') });
    }
  });
/** Türkçe iletili örnek (testler ve dil verilmeyen çağrılar) */
export const billingProfileSchema = faturaSemasi(trCevirici(FATURA_BILGISI));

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
