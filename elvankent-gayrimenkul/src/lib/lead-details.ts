import { formatDateTime } from '@/lib/format';
import { VALUATION_CONDITIONS } from '@/modules/crm/constants';

/** Değerleme formunun alanları: [kayıttaki ad (details.valuation), eski düz ad, etiket] */
const VALUATION_FIELDS = [
  ['location', 'valuation_location', 'Değerleme konumu'],
  ['gross_m2', 'valuation_m2', 'Brüt alan (m²)'],
  ['rooms', 'valuation_rooms', 'Oda'],
  ['building_age', 'valuation_age', 'Bina yaşı'],
  ['condition', 'valuation_condition', 'Durum'],
] as const;

/** Formdaki bilgi var olan müşteri kartından farklıysa (kart formla değişmez; ofis kişiyle doğrular) */
const SUBMITTED_FIELDS = [
  ['submitted_name', 'Formda yazılan ad (doğrulanmadı)'],
  ['submitted_phone', 'Formda yazılan telefon (doğrulanmadı)'],
  ['submitted_email', 'Formda yazılan e-posta (doğrulanmadı)'],
] as const;

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const asText = (v: unknown): string | null => (typeof v === 'number' || (typeof v === 'string' && v !== '') ? String(v) : null);
/** Geçersiz tarih satırı atlanır: tek bozuk değer talep sayfasını kapatmaz */
const asDate = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

/** Talebin `details` alanından talep sayfasında gösterilecek [etiket, değer] satırları; bilinmeyen anahtarlar atlanır */
export function leadDetailRows(details: unknown): [string, string][] {
  const d = asRecord(details);
  const valuation = asRecord(d.valuation);
  const rows: [string, string][] = [];
  for (const [key, flat, label] of VALUATION_FIELDS) {
    const value = asText(valuation[key]) ?? asText(d[flat]);
    if (value !== null) rows.push([label, key === 'condition' ? (VALUATION_CONDITIONS.find((c) => c.value === value)?.label ?? value) : value]);
  }
  const appointment = asDate(d.appointment_at);
  if (appointment) rows.push(['İstenen randevu', formatDateTime(appointment)]);
  for (const [key, label] of SUBMITTED_FIELDS) {
    const value = asText(d[key]);
    if (value !== null) rows.push([label, value]);
  }
  const consentAt = asDate(d.submitted_consent_at);
  if (consentAt) rows.push(['Bu formda aydınlatma metnini okudu', formatDateTime(consentAt)]);
  // Formdaki telefon / e-posta mevcut müşteriyle eşleşti: izin kendiliğinden yazılmaz, ofis doğrular
  if (d.marketing_consent_requested === true) rows.push(['Pazarlama izni', 'Formda istendi; kaydetmeden önce kişiyle doğrulayın']);
  return rows;
}
