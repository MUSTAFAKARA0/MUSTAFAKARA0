import type { Ceviri } from '@/i18n/cekirdek';
import type { OFIS_ISLEM } from '@/i18n/tr/konsol/ofis-islem';
import siteMenusu from '@/i18n/en/konsol/site-menusu';
import siteAyari from '@/i18n/en/konsol/site-ayar-formlari';
import sekme from '@/i18n/en/konsol/site-sekmeleri';
import konsol from '@/i18n/en/konsol/kabuk';
import davet from '@/i18n/en/konsol/sahip-daveti';

const en = {
  'form.adKisa': 'The office name must be at least 2 characters.',
  'form.adUzun': 'The office name can be up to 80 characters.',
  'form.kisaAd': 'The short name must be at least 3 characters (letters, numbers, hyphens).',
  'form.kisaAdAyrilmis': 'This short name is reserved by the system.',
  'form.onek': 'The listing number prefix must be 2–5 capital letters (e.g. ABC).',
  'form.plan': 'Choose a plan.',
  'form.sahipEposta': 'Enter a valid email address for the owner.',
  'form.sahipAdi': 'The owner name must be at least 2 characters.',
  anahtarYok: 'Server configuration is incomplete: SUPABASE_SERVICE_ROLE_KEY is not set.',
  sahipAcilamadi: 'The owner account could not be created. Please try again.',
  alanlar: 'Please check the highlighted fields.',
  kullaniliyor: 'This short name or prefix is already used by another office.',
  taslakAlinamadi: `The office was created ({ad}) but its website could not be set to "${siteAyari['durum.draft']}". Choose that status under ${konsol['bolum.siteler']} › ${siteMenusu.ayarlar}.`,
  siteBilgileri: 'Please check the website details.',
  manifestGecersiz: 'The website manifest is not valid.',
  aileKapali: 'This design family is switched off in the catalogue.',
  yapilandirmaYarim: `The account was created ({ad}) but the website configuration could not be completed. The website is a draft and closed to visitors; you can continue from the ${konsol['bolum.siteler']} page.`,
  aileIzni: `The design family permission could not be saved; you can add it from the ${sekme.tema} tab.`,
  alanAdiEklendi: `{ad} was added and is awaiting verification. Verify and connect it with the TXT record on the ${sekme.alanAdi} tab.`,
  alanAdiEklenemedi: `The custom domain could not be added; try again from the ${sekme.alanAdi} tab.`,
  'alanAdi.empty': 'Enter a domain.',
  'alanAdi.url': 'Enter the domain only (e.g. example.com), without https://, a path or parameters.',
  'alanAdi.port': 'A port cannot be added to a domain.',
  'alanAdi.ip': 'An IP address cannot be added as a domain.',
  'alanAdi.invalid': 'Enter a valid domain (e.g. example.com or www.example.com).',
  'alanAdi.internal': 'This is an internal or local network name; enter a public domain.',
  'alanAdi.reserved': 'This domain is reserved for the platform; enter your own domain.',
  'alanAdi.single_label': 'Include the domain extension (e.g. example.com).',
  'alanAdi.domain_taken': 'This domain is already verified or in use on another website.',
  'alanAdi.domain_exists': 'This domain has already been added.',
  'alanAdi.domain_limit': 'You can add up to 5 domains.',
  siteGecersiz: 'Invalid website.',
  siteOlusturuldu: 'Website created.',
  tasarimlarKaydedilemedi: `The designs available to the office could not be saved, so the owner cannot complete setup. Save them under ${siteMenusu.ayarlar} › ${sekme.tema} › "${sekme.ofisTasarimlari}".`,
  kurulumOkunamadi: `The initial setup status could not be read; check the designs available to the office under ${siteMenusu.ayarlar} › ${sekme.tema}.`,
  ofisYok: 'The office could not be found.',
  davetKabul: 'The invitation email was accepted by the email provider. Earlier invitation links no longer work.',
  davetIptal: 'Invitation cancelled. The link no longer works.',
  epostaAyari: 'Email sending is not configured (EMAIL_PROVIDER). The invitation is pending; you can send it once email is set up.',
  ofisAktifDegil: 'The office could not be found or is not active.',
  davetOlusmadi: 'The invitation could not be created. Please try again.',
  davetDemo: 'Demo office: the invitation email was not sent to a real address.',
  davetGitmedi: `The invitation email could not be sent. The invitation is pending; try again shortly with "${davet.gonder}".`,
  davetZamani: 'The invitation email was sent but the time could not be saved; the console may show it as not sent.',
  davetYok: 'There is no pending invitation to cancel.',
  davetIlkGitmedi: `The invitation email could not be sent. The invitation is pending; try again with "${davet.gonder}".`,
} satisfies Ceviri<typeof OFIS_ISLEM>;
export default en;
