import type { Ceviri } from '@/i18n/cekirdek';
import type { PLAN_FORMU } from '@/i18n/tr/konsol/plan-formu';

const en = {
  kaydedildi: 'Saved.',
  planAdi: 'Plan name',
  kullaniciSiniri: 'User limit',
  sinirsiz: 'Unlimited',
  ilanSiniri: 'Listing limit',
  depolama: 'Storage (MB)',
  aylikFiyat: 'Monthly price (₺)',
  belirtilmedi: 'Not set',
  ozellikler: 'Plan features ({n})',
  ozelliklerAciklama: 'These come from the plan matrix and cannot be changed here.',
  analitik: 'Analytics',
  pdf: 'PDF brochure',
  alanAdi: 'Custom domain',
  kaydet: 'Save',
} satisfies Ceviri<typeof PLAN_FORMU>;
export default en;
