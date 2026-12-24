'use client';

import { useLocale } from '#i18n';
import type { Locale } from '@/i18n/cekirdek';
import { Input } from '@/components/ui/form-controls';

const BICIMLEYICI: Record<Locale, Intl.NumberFormat> = { tr: new Intl.NumberFormat('tr-TR'), en: new Intl.NumberFormat('en-GB') };

/**
 * Binlik ayraçlı sayı girişi (ör. 4.250.000; İngilizce sayfada 4,250,000). Mobilde sayısal klavye açar.
 * Değer, ayraçsız sayı dizesi olarak dışarı verilir.
 */
export function NumberInput({
  value,
  onValueChange,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onValueChange: (raw: string) => void;
}) {
  const fmt = BICIMLEYICI[useLocale()];
  const display = value ? fmt.format(Number(value)) : '';
  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={display}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 13).replace(/^0+(?=\d)/, '');
        onValueChange(digits);
      }}
    />
  );
}
