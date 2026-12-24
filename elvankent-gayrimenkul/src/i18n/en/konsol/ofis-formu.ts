import type { Ceviri } from '@/i18n/cekirdek';
import type { OFIS_FORMU } from '@/i18n/tr/konsol/ofis-formu';

const en = {
  olusturuldu: 'Office created.',
  sahipSifresi: 'The owner sets their own password using the single-use link in the invitation email; the password is never shown to anyone.',
  mevcutHesap: 'The existing account {eposta} was added as the owner and signs in with its current password. The account and password were not changed, and no invitation email was sent.',
  ofiseGit: 'Go to office',
  ad: 'Office name',
  adIpucu: 'e.g. Example Estates',
  kisaAd: 'Short name (subdomain)',
  kisaAdOrnek: 'example',
  kisaAdIpucu: 'example → example.yourplatform.com',
  onek: 'Listing number prefix',
  onekIpucu: '2–5 letters; listing numbers are generated in the form ABC-2026-0001.',
  plan: 'Plan',
  planIpucu: 'A new office starts with a 14-day trial.',
  sahipAdi: 'Owner full name',
  sahipEposta: 'Owner email',
  sahipEpostaIpucu: 'If there is no account, one is created and the owner is automatically sent an activation invitation to set their own password.',
  olustur: 'Create office',
} satisfies Ceviri<typeof OFIS_FORMU>;
export default en;
