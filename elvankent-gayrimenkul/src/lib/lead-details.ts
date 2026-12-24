import { etiketHaritasi, trCevirici, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { TALEP_AYRINTISI } from '@/i18n/tr/panel/talep-ayrintisi';
import { DEGERLEME } from '@/i18n/tr/taksonomi/degerleme';
import { formatDateTime, formatRooms } from '@/lib/format';

/** Değerleme formunun alanları: [kayıttaki ad (details.valuation), eski düz ad, etiketin sözlük anahtarı] */
const VALUATION_FIELDS = [
  ['location', 'valuation_location', 'degerlemeKonumu'],
  ['gross_m2', 'valuation_m2', 'brutAlan'],
  ['rooms', 'valuation_rooms', 'oda'],
  ['building_age', 'valuation_age', 'binaYasi'],
  ['condition', 'valuation_condition', 'durum'],
] as const;

/** Formdaki bilgi var olan müşteri kartından farklıysa (kart formla değişmez; ofis kişiyle doğrular) */
const SUBMITTED_FIELDS = [
  ['submitted_name', 'formdakiAd'],
  ['submitted_phone', 'formdakiTelefon'],
  ['submitted_email', 'formdakiEposta'],
] as const;

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const asText = (v: unknown): string | null => (typeof v === 'number' || (typeof v === 'string' && v !== '') ? String(v) : null);
/** Geçersiz tarih satırı atlanır: tek bozuk değer talep sayfasını kapatmaz */
const asDate = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

/** Talebin `details` alanından talep sayfasında gösterilecek [etiket, değer] satırları; bilinmeyen anahtarlar atlanır. Başka dil: leadDetailRows(details, getT) */
export function leadDetailRows(details: unknown, cevir: <D extends Sozluk>(m: Modul<D>) => T<D> = trCevirici): [string, string][] {
  const t = cevir(TALEP_AYRINTISI);
  const durumlar: Record<string, string> = etiketHaritasi(DEGERLEME, 'durum', cevir(DEGERLEME));
  const d = asRecord(details);
  const valuation = asRecord(d.valuation);
  const rows: [string, string][] = [];
  // Yalnız Türkçe olmayan sayfadan gelen talepte yazılıdır (app/actions/public.ts)
  if (d.locale === 'en') rows.push([t('ziyaretciDili'), t('ziyaretciDili.en')]);
  for (const [key, flat, label] of VALUATION_FIELDS) {
    const value = asText(valuation[key]) ?? asText(d[flat]);
    if (value === null) continue;
    const metin = key === 'condition' && Object.hasOwn(durumlar, value) ? durumlar[value] : key === 'rooms' ? formatRooms(value, 'tam', cevir(BICIM)) : value;
    rows.push([t(label), metin ?? value]);
  }
  const appointment = asDate(d.appointment_at);
  if (appointment) rows.push([t('istenenRandevu'), formatDateTime(appointment, t.locale)]);
  for (const [key, label] of SUBMITTED_FIELDS) {
    const value = asText(d[key]);
    if (value !== null) rows.push([t(label), value]);
  }
  const consentAt = asDate(d.submitted_consent_at);
  if (consentAt) rows.push([t('formKvkkOnayi'), formatDateTime(consentAt, t.locale)]);
  // Formdaki telefon / e-posta mevcut müşteriyle eşleşti: izin kendiliğinden yazılmaz, ofis doğrular
  if (d.marketing_consent_requested === true) rows.push([t('pazarlamaIzni'), t('pazarlamaIzniIstendi')]);
  return rows;
}
