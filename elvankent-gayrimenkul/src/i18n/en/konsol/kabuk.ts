import type { Ceviri } from '@/i18n/cekirdek';
import type { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';

const en = {
  konsolAdi: 'Platform console',
  icerigeGec: 'Skip to content',
  site: '{marka} website',
  siteYeniSekme: '{marka} website (opens in a new tab)',
  cikis: 'Sign out',
  menuAdi: 'Platform menu',
  menuyuAc: 'Open menu',
  menuyuKapat: 'Close menu',
  'bolum.genel': 'Overview',
  'bolum.organizasyonlar': 'Offices',
  'bolum.siteler': 'Websites',
  'bolum.talepler': 'KARAYS leads',
  'bolum.planlar': 'Plans and subscriptions',
  'bolum.kullanicilar': 'All users',
  'bolum.kayitlar': 'System log',
  'bolum.ayarlar': 'KARAYS settings',
  yukleniyor: 'Loading the console…',
  geneleDon: 'Back to overview',
  dilSecimi: 'Language',
  urun: 'Real Estate Technology',
  'plan.baslangic': 'Starter',
  'plan.profesyonel': 'Professional',
  'plan.kurumsal': 'Enterprise',
} satisfies Ceviri<typeof KONSOL_KABUK>;
export default en;
