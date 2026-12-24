import type { Ceviri } from '@/i18n/cekirdek';
import type { SEO_FORMU } from '@/i18n/tr/panel/seo-formu';

const en = {
  'tur.308': 'Permanent (308) — the address has moved for good',
  'tur.307': 'Temporary (307) — a short-term redirect',
  duzenle: 'Edit',
  yeni: 'New redirect',
  duzenleBaslik: 'Edit redirect',
  aciklama: 'Sends visitors and search engines that go to an old address to the new one. There is no draft: it takes effect on your website as soon as you save.',
  kaydedildi: 'Redirect saved.',
  eskiAdres: 'Old address',
  eskiAdresIpucu: 'A path on your website, e.g. /eski-ilanlar/ev-123',
  yeniAdres: 'New address',
  yeniAdresIpucu: 'Only an address within your website, e.g. /satilik or /ilan/ornek-3-1-daire',
  turu: 'Redirect type',
  vazgec: 'Cancel',
  kaydet: 'Save',
  taslakta: 'In draft.',
  yayindaki: 'Live: {deger}',
  bosOtomatik: 'blank (automatic)',
  taslakKaydedildi: 'Saved as a draft.',
  anaBaslik: 'Home page title',
  anaBaslikIpucu: 'Shown for your home page in search results. Recommended: 30–65 characters.',
  anaAciklama: 'Home page description',
  anaAciklamaIpucu: 'Recommended: 110–160 characters. Do not make claims you cannot verify (the best, number one and so on).',
  dogrulama: 'Google Search Console verification code',
  dogrulamaIpucu: 'You can paste the code from Search Console › “HTML tag”, or the whole tag.',
  taslagaKaydet: 'Save as draft',
} satisfies Ceviri<typeof SEO_FORMU>;
export default en;
