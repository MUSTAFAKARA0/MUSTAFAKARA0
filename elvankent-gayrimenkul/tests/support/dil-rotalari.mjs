/**
 * İngilizcede taranan ekranlar (tests/e2e/dil-kalan.spec.ts). Yeni panel ekranı buraya yazılmazsa birim testi düşer
 * (tests/unit/i18n-kalan.test.mjs): İngilizcesi denetlenmeyen ekran kalmaz.
 */
/** Parametresiz panel ekranları; ayrıntı ekranlarını (ilan, talep, müşteri…) e2e testi kendi kayıtlarıyla açar */
export const PANEL_ROTALARI = [
  '/admin',
  '/admin/abonelik',
  '/admin/analitik',
  '/admin/ara',
  '/admin/ayarlar',
  '/admin/bolgeler',
  '/admin/bolgeler/yeni',
  '/admin/bugun',
  '/admin/eslesmeler',
  '/admin/gorevler',
  '/admin/guvenlik',
  '/admin/hesap',
  '/admin/icerikler',
  '/admin/icerikler/yeni',
  '/admin/ilanlar',
  '/admin/ilanlar/yeni',
  '/admin/koleksiyonlar',
  '/admin/koleksiyonlar/yeni',
  '/admin/kullanicilar',
  '/admin/medya',
  '/admin/musteriler',
  '/admin/randevular',
  '/admin/satis',
  '/admin/satis/asamalar',
  '/admin/seo',
  '/admin/sirket',
  '/admin/site',
  '/admin/site/alan-adi',
  '/admin/site/ana-sayfa',
  '/admin/site/footer',
  '/admin/site/gecmis',
  '/admin/site/header',
  '/admin/site/iletisim',
  '/admin/site/menu',
  '/admin/site/sayfalar',
  '/admin/site/seo',
  '/admin/site/tasarim',
  '/admin/takvim',
  '/admin/talepler',
  '/admin/tasarim',
  '/admin/tasarim/onizleme',
];
/** Parametreli panel ekranları: e2e testinin kayıtlarıyla açılır */
export const PANEL_AYRINTI = [
  '/admin/bolgeler/[id]',
  '/admin/icerikler/[id]',
  '/admin/icerikler/sayfa/[key]',
  '/admin/ilanlar/[id]',
  '/admin/ilanlar/[id]/brosur',
  '/admin/koleksiyonlar/[id]',
  '/admin/musteriler/[id]',
  '/admin/talepler/[id]',
];

/** İlk kurulum sihirbazı: yalnız kurulumu bekleyen ofiste açılır; e2e testi her adımını gezer */
export const KURULUM_ROTASI = '/admin/kurulum';

export const SITE_ROTALARI = ['/', '/ilanlar', '/satilik', '/kiralik', '/hakkimizda', '/hizmetlerimiz', '/iletisim', '/degerleme', '/iletisim#arama', '/bolgeler', '/blog', '/favoriler', '/karsilastir'];

/** Platform konsolu: parametresiz ekranlar */
export const KONSOL_ROTALARI = [
  '/platform',
  '/platform/ayarlar',
  '/platform/kayitlar',
  '/platform/kullanicilar',
  '/platform/odemeler',
  '/platform/organizasyonlar',
  '/platform/organizasyonlar/yeni',
  '/platform/planlar',
  '/platform/siteler',
  '/platform/siteler/tasarim-katalogu',
  '/platform/siteler/yeni',
  '/platform/talepler',
];
/** Bir ofisin konsol ekranları: e2e testinin kendi ofisiyle açılır */
export const KONSOL_AYRINTI = [
  '/platform/organizasyonlar/[id]',
  '/platform/siteler/[id]',
  '/platform/siteler/[id]/alan-adi',
  '/platform/siteler/[id]/ana-sayfa',
  '/platform/siteler/[id]/footer',
  '/platform/siteler/[id]/gecmis',
  '/platform/siteler/[id]/header',
  '/platform/siteler/[id]/marka',
  '/platform/siteler/[id]/menu',
  '/platform/siteler/[id]/ozellikler',
  '/platform/siteler/[id]/renkler',
  '/platform/siteler/[id]/sayfalar',
  '/platform/siteler/[id]/seo',
  '/platform/siteler/[id]/tema',
  '/platform/siteler/[id]/tipografi',
];
/** Oturumsuz açılan konsol ekranları */
export const KONSOL_OTURUMSUZ = ['/platform/giris', '/platform/sifremi-unuttum', '/platform/sifre-yenile'];
