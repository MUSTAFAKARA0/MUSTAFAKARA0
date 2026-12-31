import { DEFAULT_HOME_SECTIONS, type BrandField, type HomeSectionConfig, type HomeSectionType, type PageKey, type SeoConfig } from '@/site-config/schema';
import type { ColorTokens } from '@/theme-engine/settings';
import type { InteractionPattern } from '@/theme-engine/ids';

/**
 * Sürüm karşılaştırmasının kullanıcıya gösterdiği adlar (site düzenleyici formlarındaki alan adlarıyla aynı). Formlar
 * istemci bileşeni olduğu için adlar oradan alınamaz; şemaya yeni alan eklenince tür denetimi burada da ad ister.
 */
export const HOME_SECTION_NAMES: Record<HomeSectionType, string> = {
  hero: 'Karşılama alanı (arama)',
  showcase: 'Öne çıkan ilanlar',
  categories: 'Kategoriler',
  latest: 'Yeni ilanlar',
  regions: 'Bölgeler',
  process: 'Çalışma şeklimiz',
  owner_cta: 'Mülk sahipleri (değerleme çağrısı)',
  text: 'Metin bölümü',
  blog: 'Blog / Rehber',
  contact: 'İletişim',
  stats: 'Rakamlar (gerçek ilan sayıları)',
  spotlight: 'Seçilmiş ilan (editoryal)',
};

export const PAGE_NAMES: Record<PageKey, string> = {
  hakkimizda: 'Hakkımızda',
  hizmetlerimiz: 'Hizmetlerimiz',
  iletisim: 'İletişim',
  degerleme: 'Değerleme talebi',
  blog: 'Blog / Rehber',
  bolgeler: 'Bölgeler',
};

/** Site içi adreslerin adları (menü, alt bölüm ve düğme bağlantılarında adres yerine gösterilir) */
export const LINK_NAMES: Record<string, string> = {
  '/': 'Ana sayfa',
  '/ilanlar': 'Tüm ilanlar',
  '/satilik': 'Satılık ilanlar',
  '/kiralik': 'Kiralık ilanlar',
  '/konut': 'Konut ilanları',
  '/ticari': 'Ticari ilanlar',
  '/arsa': 'Arsa ilanları',
  '/satilik-daire': 'Satılık daireler',
  '/kiralik-daire': 'Kiralık daireler',
  '/satilik-villa': 'Satılık villalar',
  '/favoriler': 'Favoriler',
  '/karsilastir': 'Karşılaştırma',
  ...Object.fromEntries(Object.entries(PAGE_NAMES).map(([key, name]) => [`/${key}`, name])),
};

export const TOKEN_NAMES: Record<keyof ColorTokens, string> = {
  primary: 'Ana renk',
  secondary: 'İkincil renk',
  accent: 'Vurgu rengi',
  background: 'Sayfa zemini',
  surface: 'Kart zemini',
  text: 'Metin rengi',
  muted: 'İkincil metin rengi',
  border: 'Çizgi rengi',
  success: 'Başarı rengi',
  warning: 'Uyarı rengi',
  error: 'Hata rengi',
};

export const INTERACTION_NAMES: Record<InteractionPattern, string> = {
  'scroll-header': 'Kaydırınca belirginleşen üst bölüm',
  'image-reveal': 'Görsel yüklenince yumuşak beliriş',
};

export const SCHEMA_TYPE_NAMES: Record<SeoConfig['schemaType'], string> = {
  RealEstateAgent: 'Emlak ofisi',
  LocalBusiness: 'Yerel işletme',
  Organization: 'Kurum',
};

/**
 * Marka alanlarının yeri ve adı. `format`: 'text' eski ve yeni değer gösterilir; 'hidden' yalnız değiştiği söylenir
 * (görsel dosyası, harita koordinatı, doğrulama kodu okunacak bir değer değildir); 'hours' çalışma saati satırları.
 */
export const BRAND_NAMES: Record<BrandField, { place: 'hero' | 'identity' | 'contact' | 'colors' | 'images' | 'seo'; name: string; format: 'text' | 'hidden' | 'hours' }> = {
  display_name: { place: 'identity', name: 'Firma adı', format: 'text' },
  short_name: { place: 'identity', name: 'Kısa ad', format: 'text' },
  legal_name: { place: 'identity', name: 'Ticari unvan', format: 'text' },
  tagline: { place: 'identity', name: 'Slogan', format: 'text' },
  description: { place: 'identity', name: 'Kısa açıklama', format: 'text' },
  phone: { place: 'contact', name: 'Telefon', format: 'text' },
  whatsapp: { place: 'contact', name: 'WhatsApp', format: 'text' },
  email: { place: 'contact', name: 'E-posta', format: 'text' },
  address_line: { place: 'contact', name: 'Adres', format: 'text' },
  address_district: { place: 'contact', name: 'İlçe', format: 'text' },
  address_city: { place: 'contact', name: 'İl', format: 'text' },
  postal_code: { place: 'contact', name: 'Posta kodu', format: 'text' },
  service_area: { place: 'contact', name: 'Hizmet bölgesi', format: 'text' },
  maps_url: { place: 'contact', name: 'Harita bağlantısı', format: 'text' },
  office_latitude: { place: 'contact', name: 'Haritadaki ofis konumu', format: 'hidden' },
  office_longitude: { place: 'contact', name: 'Haritadaki ofis konumu', format: 'hidden' },
  opening_hours: { place: 'contact', name: 'Çalışma saatleri', format: 'hours' },
  working_hours_note: { place: 'contact', name: 'Çalışma saatleri notu', format: 'text' },
  instagram_url: { place: 'contact', name: 'Instagram', format: 'text' },
  facebook_url: { place: 'contact', name: 'Facebook', format: 'text' },
  x_url: { place: 'contact', name: 'X', format: 'text' },
  youtube_url: { place: 'contact', name: 'YouTube', format: 'text' },
  linkedin_url: { place: 'contact', name: 'LinkedIn', format: 'text' },
  tiktok_url: { place: 'contact', name: 'TikTok', format: 'text' },
  primary_color: { place: 'colors', name: 'Ana renk', format: 'text' },
  accent_color: { place: 'colors', name: 'Vurgu rengi', format: 'text' },
  logo_url: { place: 'images', name: 'Logo', format: 'hidden' },
  logo_mobile_url: { place: 'images', name: 'Mobil logo', format: 'hidden' },
  favicon_url: { place: 'images', name: 'Site simgesi (favicon)', format: 'hidden' },
  og_image_url: { place: 'images', name: 'Paylaşım görseli', format: 'hidden' },
  // Karşılama bölümünün kendi başlığı ve açıklaması da vardır (HOME_FIELDS); adlar karışmasın
  hero_title: { place: 'hero', name: 'Ana sayfa başlığı (site ayarı)', format: 'text' },
  hero_subtitle: { place: 'hero', name: 'Ana sayfa alt başlığı (site ayarı)', format: 'text' },
  hero_image_url: { place: 'hero', name: 'Ana sayfa görseli', format: 'hidden' },
  google_site_verification: { place: 'seo', name: 'Google doğrulama kodu', format: 'hidden' },
};

export const homeSectionsOrDefault = (home: { sections: HomeSectionConfig[] } | null): HomeSectionConfig[] => home?.sections ?? DEFAULT_HOME_SECTIONS;
