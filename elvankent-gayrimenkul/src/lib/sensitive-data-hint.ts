import { ILETISIM } from '@/i18n/tr/ortak/iletisim';

/**
 * KVKK md.6 · Serbest metin alanlarının altında gösterilen uyarı.
 * Ziyaretçi mesajı ve CRM notlarına sağlık, din vb. özel nitelikli veri girilmesini önlemeye yöneliktir; bu tür veri için
 * ofisin md.6/3'teki işleme şartı ve Kurul'un belirlediği yeterli önlemler gerekir.
 * Dile göre metin: useT(ILETISIM)('ozelVeriZiyaretci'); bu sabitler Türkçesidir.
 */
export const VISITOR_SENSITIVE_HINT: string = ILETISIM.tr.ozelVeriZiyaretci;
export const STAFF_SENSITIVE_HINT: string = ILETISIM.tr.ozelVeriEkip;
