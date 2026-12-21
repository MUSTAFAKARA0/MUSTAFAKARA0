/**
 * KT-09 · Tarayıcının yerel doğrulama durumunu (ValidityState) Türkçe, alan altında gösterilecek mesaja çevirir.
 * Saf işlev: DOM'a dokunmaz (birim testi tests/unit/kt09-validation-tr.test.mjs). Gösterim: components/common/form-validation-tr.tsx.
 */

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

/** 2026-12-31 → 31.12.2026 (yalnız tarih); diğer değerler olduğu gibi */
function show(type: string, raw: string): string {
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.split('-').reverse().join('.');
  return raw;
}

/** Hata yoksa null. Mesajlar kısa, Türkçe, "ne yapmalı" biçiminde; İngilizce tarayıcı metni asla dönmez. */
export function validationMessageTr(s: ValiditySnapshot): string | null {
  if (s.customError) return s.customMessage || 'Bu alandaki değer geçersiz.';
  if (s.valueMissing) {
    if (s.type === 'checkbox') return 'Devam etmek için bu kutuyu işaretleyin.';
    if (s.type === 'radio' || s.tag === 'select') return 'Lütfen bir seçim yapın.';
    if (s.type === 'file') return 'Lütfen bir dosya seçin.';
    return 'Bu alan zorunludur.';
  }
  if (s.typeMismatch) {
    if (s.type === 'email') return 'Geçerli bir e-posta adresi girin (örn. ad@alanadi.com).';
    if (s.type === 'url') return 'Geçerli bir web adresi girin (https:// ile başlamalı).';
    return 'Girilen değer beklenen biçimde değil.';
  }
  if (s.tooShort) return `En az ${s.minLength} karakter girin (şu an ${s.value.length}).`;
  if (s.tooLong) return `En fazla ${s.maxLength} karakter girebilirsiniz.`;
  if (s.patternMismatch) return s.title ? `Beklenen biçim: ${s.title}` : 'Girilen değer beklenen biçimde değil.';
  if (s.rangeUnderflow) {
    return DATE_TYPES.has(s.type) ? `${show(s.type, s.min)} ya da sonrası bir değer girin.` : `Değer en az ${s.min} olmalıdır.`;
  }
  if (s.rangeOverflow) {
    return DATE_TYPES.has(s.type) ? `${show(s.type, s.max)} ya da öncesi bir değer girin.` : `Değer en çok ${s.max} olabilir.`;
  }
  if (s.stepMismatch) return 'Geçerli bir değer girin.';
  if (s.badInput) return s.type === 'number' ? 'Lütfen yalnızca rakam girin.' : 'Geçerli bir değer girin.';
  return null;
}
