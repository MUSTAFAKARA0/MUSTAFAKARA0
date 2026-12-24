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

/** Platform konsolu: İngilizcesi bitince ekranlar buraya eklenir (i18n/konsol-yollari.ts › KONSOL_CEVRILEN) */
export const KONSOL_ROTALARI = [];
