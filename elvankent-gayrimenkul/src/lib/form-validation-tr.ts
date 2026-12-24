/**
 * KT-09 · Tarayıcının yerel doğrulama durumunu (ValidityState) sayfa dilinde, alan altında gösterilecek mesaja çevirir.
 * Saf işlev: DOM'a dokunmaz (birim testi tests/unit/kt09-dogrulama-tr.test.mjs). Gösterim: components/common/form-validation-tr.tsx.
 */

import { trCevirici, type T } from '@/i18n/cekirdek';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';

type DogrulamaT = T<typeof DOGRULAMA.tr>;
const TR = trCevirici(DOGRULAMA);

export interface ValiditySnapshot {
  tag: 'input' | 'select' | 'textarea';
  /** input türü (email, url, date, number, checkbox, radio, file …) */
  type: string;
  valueMissing: boolean;
  typeMismatch: boolean;
  tooShort: boolean;
  tooLong: boolean;
  patternMismatch: boolean;
  rangeUnderflow: boolean;
  rangeOverflow: boolean;
  stepMismatch: boolean;
  badInput: boolean;
  customError: boolean;
  value: string;
  minLength: number;
  maxLength: number;
  min: string;
  max: string;
  /** Uygulamanın verdiği `title` (örn. pattern açıklaması) ya da setCustomValidity metni */
  title: string;
  customMessage: string;
}

const DATE_TYPES = new Set(['date', 'time', 'datetime-local', 'month', 'week']);

type Ay = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** ISO değerini okunur biçime çevirir: 2026-12-31 → 31.12.2026; 2026-12-31T09:30 → 31.12.2026 09:30; 2026-12 → Aralık 2026; 2026-W05 → 2026 yılı 5. hafta */
export function showValue(type: string, raw: string, t: DogrulamaT = TR): string {
  let m: RegExpMatchArray | null;
  if (type === 'date' && (m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return t('gunAyYil', { gun: m[3], ay: m[2], yil: m[1] });
  if (type === 'datetime-local' && (m = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/))) return `${t('gunAyYil', { gun: m[3], ay: m[2], yil: m[1] })} ${m[4]}`;
  if (type === 'month' && (m = raw.match(/^(\d{4})-(0[1-9]|1[0-2])$/))) return t('ayYil', { ay: t(`ay.${Number(m[2]) as Ay}`), yil: m[1] });
  if (type === 'week' && (m = raw.match(/^(\d{4})-W(\d{2})$/))) return t('yilHafta', { yil: m[1], hafta: Number(m[2]) });
  return raw;
}

/** Hata yoksa null. Mesajlar kısa, sayfa dilinde (varsayılan Türkçe), "ne yapmalı" biçiminde; tarayıcının kendi metni asla dönmez. */
export function validationMessageTr(s: ValiditySnapshot, t: DogrulamaT = TR): string | null {
  if (s.customError) return s.customMessage || t('gecersiz');
  if (s.valueMissing) {
    if (s.type === 'checkbox') return t('kutuyuIsaretle');
    if (s.type === 'radio' || s.tag === 'select') return t('secimYap');
    if (s.type === 'file') return t('dosyaSec');
    return t('zorunlu');
  }
  if (s.typeMismatch) {
    if (s.type === 'email') return t('epostaOrnekli');
    if (s.type === 'url') return t('webAdresiHttps');
    return t('bicim');
  }
  if (s.tooShort) return t('enAzKarakterSimdi', { n: s.minLength, simdi: s.value.length });
  if (s.tooLong) return t('enFazlaKarakter', { n: s.maxLength });
  if (s.patternMismatch) return s.title ? t('bicimAciklamali', { bicim: s.title }) : t('bicim');
  if (s.rangeUnderflow) {
    return DATE_TYPES.has(s.type) ? t('tarihVeSonrasi', { tarih: showValue(s.type, s.min, t) }) : t('enAzDeger', { deger: s.min });
  }
  if (s.rangeOverflow) {
    return DATE_TYPES.has(s.type) ? t('tarihVeOncesi', { tarih: showValue(s.type, s.max, t) }) : t('enCokDeger', { deger: s.max });
  }
  if (s.stepMismatch) return t('gecerliDeger');
  if (s.badInput) return s.type === 'number' ? t('yalnizRakam') : t('gecerliDeger');
  return null;
}
