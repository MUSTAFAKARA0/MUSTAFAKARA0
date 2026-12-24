'use client';

import { useT } from '#i18n';
import { Field, Select } from '@/components/ui/form-controls';
import { DIL_ADLARI, LOCALES, type Locale } from '@/i18n/cekirdek';
import { SECKI_FORMU } from '@/i18n/tr/panel/secki-formu';

/** Yalnız ofisin İngilizce sitesi yayındayken gösterilir */
export function PresentationLanguageField({ id, value, onChange }: { id: string; value: Locale; onChange: (dil: Locale) => void }) {
  const t = useT(SECKI_FORMU);
  return (
    <Field label={t('dil')} htmlFor={id} hint={t('dilIpucu')}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value === 'en' ? 'en' : 'tr')}>
        {LOCALES.map((dil) => (
          <option key={dil} value={dil}>
            {DIL_ADLARI[dil].ad}
          </option>
        ))}
      </Select>
    </Field>
  );
}
