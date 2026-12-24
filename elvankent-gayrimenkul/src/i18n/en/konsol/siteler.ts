import type { Ceviri } from '@/i18n/cekirdek';
import type { KONSOL_SITELER } from '@/i18n/tr/konsol/siteler';

const en = {
  aciklama: 'Manage the appearance, pages, SEO and live status of your clients\' websites here. Listings and CRM are in each office\'s own panel.',
  katalog: 'Design catalogue',
  yeni: 'Create new site',
  yeniAciklama: 'Open a new website for a client: choose the site type and design, preview it with the real components, then create it. The site carries only the design package you choose.',
  bosBaslik: 'No sites yet',
  bosAciklama: 'When you create a new client office, its website appears here automatically.',
  tablo: 'Websites',
  'sutun.site': 'Site',
  'sutun.durum': 'Status',
  'sutun.alanAdi': 'Domain',
  'sutun.tema': 'Theme',
  'sutun.yayin': 'Published',
  'sutun.islemler': 'Actions',
  taslakVar: 'Unpublished changes',
  adresYok: 'No address',
  surum: 'Version {no}',
  varsayilan: 'Default design',
  onizle: 'Preview',
  yonet: 'Manage',
  kartSatiri: 'Theme: {tema} · {surum}',
  kartSatiriTaslak: 'Theme: {tema} · {surum} · unpublished changes',
  onizlemeNotu: 'The preview link opens in a new tab and shows the draft in your browser only.',
} satisfies Ceviri<typeof KONSOL_SITELER>;
export default en;
