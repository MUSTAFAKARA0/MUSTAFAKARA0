import {
  BarChart3,
  Building2,
  CalendarCheck,
  Globe,
  Handshake,
  Inbox,
  LayoutTemplate,
  Presentation,
  UsersRound,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { CARD_PLAN_KEYS, PLAN_NAMES, planPhrase } from '@/components/karay/plans';
import { PLAN_IDS, type FeatureKey } from '@/platform/features/catalog';
import { THEME_LIST } from '@/theme-engine/themes';

/*
 * KARAYS tanıtım sayfasının içeriği (APEX + SIGNATURE, 2027). Yalnızca ana dalda ve canlıda GERÇEKTEN var olan yetenekler
 * anlatılır (scratchpad satış envanteri "Canlı" satırları): CRM ve satış aşamaları, görevler / takvim / Bugün, KARAYS Match,
 * Akıllı Sunum, analitik, ekip ve roller, ofis siteleri ve temalar, paketler. Henüz canlı olmayanlar (talep haritası, çevrimiçi
 * ödeme, sabah özeti e-postası gönderimi) YAZILMAZ. Müşteri sayısı, istatistik, referans veya yorum yoktur (KARAY-31); sayfadaki
 * her sayı bu dizilerin uzunluğundan türetilir. Paket bilgisi elle yazılmaz: plans.ts üzerinden src/platform/features/catalog.ts.
 */

/** Paket adları sırayla: "Başlangıç, Profesyonel ve Kurumsal" */
const PLAN_LIST = `${PLAN_IDS.slice(0, -1).map((p) => PLAN_NAMES[p]).join(', ')} ve ${PLAN_NAMES[PLAN_IDS[PLAN_IDS.length - 1]]}`;

export type ModuleKey = 'crm' | 'gorev' | 'match' | 'sunum' | 'analitik' | 'ekip' | 'talep' | 'ilan' | 'site' | 'alan';

export interface ProductModule {
  key: ModuleKey;
  icon: LucideIcon;
  title: string;
  text: string;
  /** Rozet: bu anahtarların hepsini içeren paketler (yoksa her pakette) */
  plan?: readonly FeatureKey[];
  /** Izgarada geniş kart */
  wide?: boolean;
}

export const MODULES: readonly ProductModule[] = [
  {
    key: 'match',
    icon: Handshake,
    title: 'KARAYS Match',
    text: 'Müşterinin arama kriterlerini yayındaki ilanlarla iki yönlü eşleştirir; bütçesine yakın ilanları ayrıca listeler. İlk kesin eşleşmede müşterinin sorumlu danışmanına panelde bildirim düşer.',
    plan: CARD_PLAN_KEYS.match,
    wide: true,
  },
  {
    key: 'sunum',
    icon: Presentation,
    title: 'Akıllı Sunum',
    text: 'Seçtiğiniz ilanları müşteriye özel bir bağlantıyla paylaşırsınız. Müşterinin açtığı ilanlar, verdiği tepki ve randevu isteği panelinize döner.',
    plan: CARD_PLAN_KEYS.sunum,
  },
  {
    key: 'crm',
    icon: Workflow,
    title: 'Müşteriler ve satış aşamaları',
    text: `Müşteri kartı, notlar, randevular, standart satış aşamaları ve müşterinin aradığı gayrimenkulün kriterleri (bölge, bütçe, oda, m²). Kanban görünümü, özel aşamalar ve müşteri zaman çizelgesi ${planPhrase(['crm.kanban', 'crm.stages_custom', 'crm.timeline'])} paketlerinde.`,
    plan: CARD_PLAN_KEYS.crm,
  },
  {
    key: 'gorev',
    icon: CalendarCheck,
    title: 'Görevler, takvim ve Bugün',
    text: 'Son tarihli görevler ve hatırlatmalar, takvim görünümü. Girişte açılan Bugün ekranı günün takiplerini, randevularını ve görevlerini tek listede toplar.',
    plan: CARD_PLAN_KEYS.gorev,
  },
  {
    key: 'analitik',
    icon: BarChart3,
    title: 'Analitik',
    text: `İlan görüntülenme, favori, WhatsApp ve telefon tıklamaları her pakette. İlk yanıt süresi, randevuya ve satışa dönüşüm ile kaybedilen işlerin nedenleri ${planPhrase(['analytics.conversion'])} paketlerinde.`,
    wide: true,
  },
  {
    key: 'ekip',
    icon: UsersRound,
    title: 'Ekip, roller ve davet',
    text: `Ekibinizi panelden davet edersiniz; herkes kendi rolüyle (sahip, yönetici, danışman, editör, izleyici) çalışır. Danışman bazında performans ve ekip raporu ${planPhrase(CARD_PLAN_KEYS.ekip)} paketinde.`,
  },
  {
    key: 'talep',
    icon: Inbox,
    title: 'Web talepleri',
    text: 'Sitenizdeki iletişim, ilan, değerleme ve "aradığım gayrimenkul" formları tek listede toplanır; e-posta bildirimi ve durum takibi.',
  },
  {
    key: 'ilan',
    icon: Building2,
    title: 'İlan yönetimi',
    text: `Adım adım ilan girişi, çoklu fotoğraf, taslak ve onay, satıldı / kiralandı durumu ve QR kod. PDF broşür ${planPhrase(['pdf.brochure'])} paketlerinde.`,
  },
  {
    key: 'site',
    icon: LayoutTemplate,
    title: 'Ofis web sitesi',
    text: `Sizin logonuz ve renklerinizle yayınlanan site: ilanlar, bölgeler, hizmetler, değerleme, blog, iletişim. ${THEME_LIST.length} tema arasından kurulumda seçilir.`,
  },
  {
    key: 'alan',
    icon: Globe,
    title: 'Alan adı ve SEO',
    text: 'Site kendi alan adınızda yayınlanır; DNS adımları panelde gösterilir. Sayfa başlıkları, paylaşım görselleri, site haritası ve yapılandırılmış veri hazırdır.',
  },
];

/** Bir talebin panel içindeki yolu (gerçek sıra: talep → kriter → eşleşme → sunum → görev → satış aşaması) */
export const JOURNEY: readonly { title: string; text: string; tag: string; plan?: readonly FeatureKey[] }[] = [
  { tag: 'Talep', title: 'Talep panele düşer', text: 'Sitenizdeki formlardan gelen her talep Talepler listesinde durumuyla görünür; size e-posta bildirimi gelir.' },
  { tag: 'Kriter', title: 'Aradığı şey kayda geçer', text: 'Bölge, bütçe, oda, m² ve olmazsa olmaz özellikler müşterinin kriteri olur. Sitedeki arama formu kriteri doğrudan açar.' },
  { tag: 'Eşleşme', title: 'Uyan ilanlar bulunur', text: 'KARAYS Match kriteri yayındaki ilanlarla karşılaştırır; yeni bir ilan girdiğinizde uyan müşteriler de listelenir.', plan: CARD_PLAN_KEYS.match },
  { tag: 'Sunum', title: 'Müşteriye özel seçki gider', text: 'Akıllı Sunum bağlantısını müşteri telefonundan açar; tepkileri ve randevu isteği panele döner.', plan: CARD_PLAN_KEYS.sunum },
  { tag: 'Görev', title: 'Takip unutulmaz', text: 'Randevu ve takip görevi takvime girer; ertesi sabah Bugün ekranında karşınızdadır.', plan: CARD_PLAN_KEYS.gorev },
  { tag: 'Satış', title: 'İş sonuçlanır', text: 'Müşteri satış aşamalarında ilerler; kazanılan ve kaybedilen işler nedenleriyle analitiğe yansır.' },
];

export const STEPS = [
  { title: 'Tanışma', text: 'Formu doldurun; ofisinizi, ilan sayınızı ve ihtiyaçlarınızı konuşalım.' },
  { title: 'Kurulum', text: 'Ofisiniz platformda açılır; logo, renkler, tema ve iletişim bilgileriniz taslak olarak hazırlanır.' },
  { title: 'Önizleme ve alan adı', text: 'Sitenizi yayından önce önizlersiniz; alan adınız bağlanır.' },
  { title: 'Yayın ve yönetim', text: 'Site yayına alınır; ilanlarınızı, taleplerinizi ve müşterilerinizi kendi panelinizden yönetirsiniz.' },
] as const;

/** Site yayın akışı: chip, ürün arayüzündeki durum kavramlarıdır (Taslak, Önizleme, Canlı, Önceki sürüm) */
export const WALK_STEPS = [
  { title: 'Taslağa kaydedin', text: 'Değişiklikler önce taslağa yazılır; ziyaretçileriniz hiçbir şey görmez.', chip: 'Taslak' },
  { title: 'Önizleyin', text: 'Taslağı yalnızca kendi tarayıcınızda görürsünüz; ziyaretçiler canlı siteyi görmeye devam eder.', chip: 'Önizleme' },
  { title: 'Yayınlayın', text: 'Tek tıkla canlıya alın; her yayın yeni bir sürümdür.', chip: 'Canlı' },
  { title: 'Gerekirse geri alın', text: 'Geçmiş sekmesinden önceki sürüme dönersiniz.', chip: 'Önceki sürüm' },
] as const;

export const ROLES = ['Sahip', 'Yönetici', 'Danışman', 'Editör', 'İzleyici'] as const;

export const SECURITY = [
  ['Ofisler birbirinden ayrı', 'Satır düzeyi güvenlik (RLS): bir ofis başka bir ofisin ilanını, müşterisini veya talebini okuyamaz.'],
  ['Rol bazlı yetki', 'Sahip, yönetici, danışman, editör ve izleyici rolleri; her işlem sunucuda yetkiyle kontrol edilir.'],
  ['İki adımlı doğrulama', 'Doğrulama uygulamasıyla (TOTP) ikinci adım; ofis bunu yöneticiler için zorunlu kılabilir.'],
  ['İşlem kayıtları', 'Yayın, marka, kullanıcı ve ayar değişiklikleri kim ve ne zaman bilgisiyle kaydedilir.'],
] as const;

export const FAQ = [
  { q: 'KARAYS bir emlak ofisi mi?', a: 'Hayır. KARAYS, emlak ofislerine yazılım altyapısı sağlayan bir gayrimenkul teknolojileri şirketidir. İlan sahibi değildir, emlak hizmeti vermez.' },
  { q: 'Sitemde KARAYS adı görünür mü?', a: 'Hayır. Siteniz kendi logonuz, adınız, renkleriniz ve alan adınızla yayınlanır (beyaz etiket). Panelde de ofisinizin adı ve renkleri görünür.' },
  { q: 'Mevcut alan adımı kullanabilir miyim?', a: 'Evet. Alan adınız platforma bağlanır; gerekli DNS kayıtları panelde adım adım gösterilir.' },
  { q: 'Verilerim diğer ofislerle karışır mı?', a: 'Hayır. Her ofisin ilanları, müşterileri ve talepleri veritabanı düzeyinde ayrıdır; bir ofis başka bir ofisin verisini göremez.' },
  {
    q: 'Sitenin görünümünü sonradan değiştirebilir miyim?',
    a: 'Kısmen. Tasarım ailesi, tema, renk paleti, yazı tipi ile ana ve vurgu rengi kurulumda bir kez seçilir ve sonra kilitlenir; değiştirmek isterseniz KARAYS ile iletişime geçersiniz. Logo, ofis adı, slogan, iletişim bilgileri, sayfa metinleri, menü, header, footer ve SEO ayarlarını her zaman kendiniz değiştirirsiniz; değişiklikler önce taslakta önizlenir, sonra yayınlanır.',
  },
  {
    q: 'Paketler ve fiyatlandırma nasıl?',
    a: `${PLAN_LIST} olmak üzere ${PLAN_IDS.length} paket var; hangi özelliğin hangi pakette olduğu Paketler tablosunda. Fiyat ve paket sınırları için ofisinizin ihtiyaçlarına göre bilgi veriyoruz; "Bilgi al" formunu doldurmanız yeterli.`,
  },
  {
    q: 'İlan portallarındaki ilanlarım otomatik aktarılır mı?',
    a: 'Hayır. Bugün ilan portallarından otomatik aktarma yok; platform ilanlarınızı portallara da göndermez. İlanlar panelde adım adım girilir.',
  },
  {
    q: 'Verilerimi dışarı alabilir miyim?',
    a: 'Evet. Ofis sahibi ve yöneticiler ilanlarınızı, müşterilerinizi ve taleplerinizi Ayarlar › Veri dışa aktarma bölümünden CSV veya JSON olarak indirebilir (fotoğraflar bu dosyalara dahil değildir).',
  },
] as const;

/** Başlık ve alt bilgi menüsü; bölüm kimlikleri page.tsx'tedir */
export const KARAY_SECTIONS = [
  { href: '/karay#yolculuk', label: 'Nasıl çalışır' },
  { href: '/karay#ozellikler', label: 'Özellikler' },
  { href: '/karay#siteler', label: 'Ofis siteleri' },
  { href: '/karay#paketler', label: 'Paketler' },
  { href: '/karay#guvenlik', label: 'Güvenlik' },
  { href: '/karay#sss', label: 'SSS' },
] as const;

/** Mobil menüde ek bağlantı (ürün turu videosu) */
export const KARAY_SHEET_EXTRA = { href: '/karay#tanitim', label: 'Ürün turu' } as const;
