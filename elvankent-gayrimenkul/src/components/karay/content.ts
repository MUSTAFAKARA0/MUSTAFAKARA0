import {
  BarChart3,
  Building2,
  CalendarCheck,
  Eye,
  FileClock,
  Globe,
  Handshake,
  Inbox,
  LayoutTemplate,
  Palette,
  Presentation,
  Search,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { PLAN_NAMES, planPhrase } from '@/components/karay/plans';
import { PLAN_IDS } from '@/platform/features/catalog';
import { THEME_LIST } from '@/theme-engine/themes';

/*
 * KARAYS sayfasının içeriği. Yalnızca platformda GERÇEKTEN var olan özellikler anlatılır; müşteri sayısı,
 * istatistik, referans veya yorum yoktur. Sayfadaki her sayı bu dizilerin uzunluğundan türetilir. Paket bilgisi (rozet, tablo,
 * "… paketlerde" ifadeleri) elle yazılmaz: plans.ts üzerinden src/platform/features/catalog.ts'ten türer.
 */

/** Paket adları sırayla: "Başlangıç, Profesyonel ve Kurumsal" */
const PLAN_LIST = `${PLAN_IDS.slice(0, -1).map((p) => PLAN_NAMES[p]).join(', ')} ve ${PLAN_NAMES[PLAN_IDS[PLAN_IDS.length - 1]]}`;

export type FeatureKey =
  | 'web'
  | 'ilan'
  | 'crm'
  | 'talep'
  | 'marka'
  | 'yayin'
  | 'seo'
  | 'alan'
  | 'mobil'
  | 'olcum'
  | 'guvenlik'
  | 'surum'
  | 'match'
  | 'sunum'
  | 'gorev'
  | 'satis'
  | 'ekip';

export const FEATURES: readonly { key: FeatureKey; icon: LucideIcon; title: string; text: string }[] = [
  { key: 'web', icon: LayoutTemplate, title: 'Ofisinize özel emlak web sitesi', text: 'Hazır sayfalar: ilanlar, bölgeler, hizmetler, değerleme talebi, blog, iletişim. Kod yazmadan yayına alınır.' },
  { key: 'ilan', icon: Building2, title: 'İlan yönetimi', text: `Adım adım ilan girişi, çoklu fotoğraf, taslak ve onay akışı, satıldı/kiralandı durumu ve QR kod. PDF broşür: ${planPhrase(['pdf.brochure'])} paketlerinde.` },
  { key: 'crm', icon: Users, title: 'CRM ve müşteri yönetimi', text: 'Müşteri kartları ve notlar, randevular, standart satış aşamaları ve müşterinin aradığı gayrimenkulün kriterleri (bölge, bütçe, oda, m²).' },
  { key: 'talep', icon: Inbox, title: 'Talep yönetimi', text: 'Web sitesinden gelen iletişim, ilan ve değerleme talepleri tek listede; e-posta bildirimi ve durum takibi.' },
  { key: 'marka', icon: Palette, title: 'Marka ve tema', text: `${THEME_LIST.length} farklı tema, hazır renk paletleri ve yazı tipleri arasından kurulumda seçim; logo, header ve footer sonradan da değişir. Her ofis kendi markasıyla.` },
  { key: 'yayin', icon: Eye, title: 'Taslak → önizleme → yayın', text: 'Değişiklikler önce taslağa kaydedilir, canlı siteyi bozmadan önizlenir, tek tıkla yayınlanır; eski sürüme dönülebilir.' },
  { key: 'seo', icon: Search, title: 'SEO', text: 'Sayfa başlıkları, açıklamalar, paylaşım görselleri, site haritası, kanonik adresler ve yapılandırılmış veri (RealEstateAgent).' },
  { key: 'alan', icon: Globe, title: 'Kendi alan adınız', text: 'Site kendi alan adınızda yayınlanır; DNS adımları panelde gösterilir.' },
  { key: 'mobil', icon: Smartphone, title: 'Mobil uyumlu', text: 'Site ve yönetim paneli telefonda uygulama gibi çalışır: menü, filtreler, formlar ve fotoğraflar mobile göre tasarlandı.' },
  { key: 'olcum', icon: BarChart3, title: 'Ölçüm', text: 'İlan görüntülenme, favori, WhatsApp ve telefon tıklamaları ile talep kaynakları panelde; yalnızca gerçek veriler.' },
  { key: 'guvenlik', icon: ShieldCheck, title: 'Güvenlik ve yalıtım', text: 'Her ofisin verisi veritabanı düzeyinde (RLS) ayrıdır; rol bazlı yetki, iki adımlı doğrulama ve işlem kayıtları.' },
  { key: 'surum', icon: FileClock, title: 'Sürüm geçmişi', text: 'Her yayın bir sürümdür; kim, ne zaman, hangi notla yayınladı görülür ve önceki sürüme dönülür.' },
  { key: 'match', icon: Handshake, title: 'KARAYS Match', text: 'Müşterinin arama kriterlerini yayındaki ilanlarla iki yönlü eşleştirir; bütçeye yakın ilanları ayrıca gösterir. Yeni eşleşmede sorumlu danışmana panelde bildirim düşer.' },
  { key: 'sunum', icon: Presentation, title: 'Akıllı Sunum', text: 'Müşteriye özel ilan seçkisi ve paylaşım bağlantısı. Müşterinin bağlantıyı açtığı, ilanlara verdiği tepki ve randevu isteği panele düşer.' },
  { key: 'gorev', icon: CalendarCheck, title: 'Görevler ve takvim', text: 'Son tarihli görevler ve hatırlatmalar, takvim görünümü. Girişte açılan Bugün ekranı günün takiplerini ve görevlerini tek listede toplar.' },
  { key: 'satis', icon: TrendingUp, title: 'Satış analitiği', text: 'Seçilen dönemde ilk yanıt süresi, randevuya ve satışa dönüşüm, kaynaklara göre sonuç ve kaybedilen işlerin nedenleri.' },
  { key: 'ekip', icon: UsersRound, title: 'Danışman performansı', text: 'Danışman bazında talep, yanıt süresi, randevu, kazanılan ve kaybedilen işler, zamanında tamamlanan görevler; ekip raporu CSV olarak indirilir.' },
];

export const PROBLEMS = [
  'Web sitesi bir ajansa bağlı; küçük bir değişiklik için bile beklemek gerekiyor.',
  'İlanlar, müşteriler ve gelen talepler farklı yerlerde dağınık duruyor.',
  'Site hazır bir şablona benziyor; ofisin kendi markasını yansıtmıyor.',
  'Telefonda yavaş ya da kullanışsız bir site ziyaretçiyi kaybettiriyor.',
  'Arama motorlarında görünürlük için teknik ayarlar yapılmamış.',
] as const;

export const SOLUTIONS = [
  'Web siteniz, ilanlarınız ve müşterileriniz tek panelde.',
  'Logonuzu, menünüzü ve sayfa metinlerinizi kendiniz yönetin; önce önizleyin, sonra yayınlayın.',
  'Siteden gelen her talep otomatik olarak panelinize düşer.',
  'Mobil öncelikli, hızlı ve SEO uyumlu altyapı hazır gelir.',
  'Kendi alan adınız, kendi logonuz: sitede platformun değil, sizin markanız görünür.',
] as const;

export const STEPS = [
  { title: 'Tanışma', text: 'Formu doldurun; ofisinizi, ilan sayınızı ve ihtiyaçlarınızı konuşalım.' },
  { title: 'Kurulum', text: 'Ofisiniz platformda açılır; logo, renkler, tema ve iletişim bilgileriniz taslak olarak hazırlanır.' },
  { title: 'Önizleme ve alan adı', text: 'Sitenizi yayından önce önizlersiniz; alan adınız bağlanır.' },
  { title: 'Yayın ve yönetim', text: 'Site yayına alınır; ilanlarınızı, taleplerinizi ve müşterilerinizi kendi panelinizden yönetirsiniz.' },
] as const;

/** Yayın akışı: sticky anlatımın dört adımı; chip, ürün arayüzündeki durum kavramlarıdır (Taslak, Önizleme, Canlı, Önceki sürüm) */
export const WALK_STEPS = [
  { title: 'Taslağa kaydedin', text: 'Değişiklikler önce taslağa yazılır; ziyaretçileriniz hiçbir şey görmez.', chip: 'Taslak' },
  { title: 'Önizleyin', text: 'Taslağı yalnızca sizin tarayıcınızda görün; ziyaretçiler canlı siteyi görmeye devam eder.', chip: 'Önizleme' },
  { title: 'Yayınlayın', text: 'Tek tıkla canlıya alın; her yayın yeni bir sürümdür.', chip: 'Canlı' },
  { title: 'Gerekirse geri alın', text: 'Geçmiş sekmesinden önceki sürüme dönün.', chip: 'Önceki sürüm' },
] as const;

export const ROLES = ['Sahip', 'Yönetici', 'Danışman', 'Editör', 'İzleyici'] as const;

/** Tek panelde yönetilen alanlar (hero'daki vurgulu satır); hepsi FEATURES'ta karşılığı olan gerçek özelliklerdir */
export const PANEL_WORDS = ['web siteniz', 'ilanlarınız', 'müşterileriniz', 'talepleriniz', 'markanız'] as const;

export const SECURITY = [
  ['Veritabanı düzeyinde yalıtım', 'Satır düzeyi güvenlik (RLS): bir ofis başka bir ofisin ilanını, müşterisini veya talebini okuyamaz.'],
  ['Rol bazlı yetki', 'Sahip, yönetici, danışman, editör ve izleyici rolleri; her işlem sunucuda yetkiyle kontrol edilir.'],
  ['İki adımlı doğrulama', 'Yöneticiler için doğrulama uygulamasıyla (TOTP) ikinci adım; ofis bunu zorunlu kılabilir.'],
  ['İşlem kayıtları', 'Önemli işlemler (yayın, marka, kullanıcı, ayar değişikliği) kim ve ne zaman bilgisiyle kaydedilir.'],
] as const;

export const FAQ = [
  { q: 'KARAYS bir emlak ofisi mi?', a: 'Hayır. KARAYS, emlak ofislerine yazılım altyapısı sağlayan bir gayrimenkul teknolojileri şirketidir. İlan sahibi değildir, emlak hizmeti vermez.' },
  { q: 'Sitemde KARAYS adı görünür mü?', a: 'Hayır. Siteniz kendi logonuz, adınız, renkleriniz ve alan adınızla yayınlanır (beyaz etiket).' },
  { q: 'Mevcut alan adımı kullanabilir miyim?', a: 'Evet. Alan adınız platforma bağlanır; gerekli DNS kayıtları panelde adım adım gösterilir.' },
  { q: 'Verilerim diğer ofislerle karışır mı?', a: 'Hayır. Her ofisin ilanları, müşterileri ve talepleri veritabanı düzeyinde ayrıdır; bir ofis başka bir ofisin verisini göremez.' },
  {
    q: 'Sitenin görünümünü sonradan değiştirebilir miyim?',
    a: `Kısmen. Tasarım ailesi, tema, renk paleti, yazı tipi ile ana ve vurgu rengi kurulumda bir kez seçilir ve sonra kilitlenir; değiştirmek isterseniz KARAYS ile iletişime geçersiniz. Logo, ofis adı, slogan, iletişim bilgileri, sayfa metinleri, menü, header, footer ve SEO ayarlarını ise her zaman kendiniz değiştirirsiniz; değişiklikler önce taslakta önizlenir, sonra yayınlanır.`,
  },
  {
    q: 'Paketler ve fiyatlandırma nasıl?',
    a: `${PLAN_LIST} olmak üzere ${PLAN_IDS.length} paket var; hangi özelliğin hangi pakette olduğu yukarıdaki tabloda. Fiyat ve paket sınırları (kullanıcı, ilan, depolama) için "Bilgi al" formundan iletişime geçin.`,
  },
  {
    q: 'İlan portallarındaki ilanlarım otomatik aktarılır mı?',
    a: 'Hayır. Bugün ilan portallarından otomatik aktarma yok; platform ilanlarınızı portallara da göndermez. İlanlar panelde adım adım girilir.',
  },
  {
    q: 'KARAYS\'ten ayrılırsam verilerim ne olur?',
    a: 'Ofis sahibi ve yöneticiler ilanlarınızı, müşterilerinizi ve taleplerinizi istedikleri an Ayarlar › Veri dışa aktarma bölümünden CSV veya JSON olarak indirebilir (fotoğraflar bu dosyalara dahil değildir). Abonelik sona erdiğinde verileriniz otomatik olarak silinmez; silme elle ve kayıt altında yapılır.',
  },
] as const;

/** Başlık ve alt bilgi menüsü (D "Gün Işığı"); bölüm kimlikleri page.tsx'tedir */
export const KARAY_SECTIONS = [
  { href: '/karay#akis', label: 'Yayın akışı' },
  { href: '/karay#oyun', label: 'Oyun alanı' },
  { href: '/karay#ozellikler', label: 'Özellikler' },
  { href: '/karay#paketler', label: 'Paketler' },
  { href: '/karay#tasarimlar', label: 'Tasarımlar' },
  { href: '/karay#guvenlik', label: 'Güvenlik' },
  { href: '/karay#sss', label: 'SSS' },
] as const;

/** Mobil menüde ek bağlantı (yönetim paneli bölümü) */
export const KARAY_SHEET_EXTRA = { href: '/karay#panel', label: 'Yönetim paneli' } as const;

/** Panel bölümündeki üç madde: hepsi FEATURES'ta karşılığı olan gerçek yetenekler */
export const PANEL_POINTS = [
  'Talepler tek listede, durum takibiyle',
  'İlan görüntülenme, favori, WhatsApp ve telefon tıklamaları',
  `Rol bazlı yetki: ${ROLES.map((r) => r.toLocaleLowerCase('tr')).join(', ')}`,
] as const;
