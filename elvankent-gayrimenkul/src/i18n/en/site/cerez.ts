import type { Ceviri } from '@/i18n/cekirdek';
import type { CEREZ } from '@/i18n/tr/site/cerez';

const en = {
  tercihler: 'Cookie preferences',
  bildirim: 'Cookie notice',
  metin: 'We use only essential cookies; anonymous measurement (Vercel Web Analytics, Speed\u00a0Insights) runs only with your permission.',
  politika: 'Cookie policy',
  kabul: 'Accept',
  reddet: 'Reject',
  tercihlerDugme: 'Preferences',
  zorunlu: 'Essential',
  zorunluAciklama:
    'Needed for the site to work and stay secure (for example, keeping your cookie choice and saved listings in your browser, and the administrator session). Cannot be turned off.',
  analitik: 'Analytics',
  analitikAciklama:
    'Vercel Web Analytics (anonymous page visit statistics) and Vercel Speed Insights (page speed measurement). They do not use cookies; visits are counted in aggregate and are not matched to your identity. Provider: Vercel Inc. (USA). Loaded only if you allow it; you can withdraw your permission here at any time.',
  vazgec: 'Cancel',
  kaydet: 'Save preferences',
  pencereAciklama: 'You can choose which types of cookies you allow.',
} satisfies Ceviri<typeof CEREZ>;
export default en;
