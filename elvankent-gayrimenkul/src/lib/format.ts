// '#i18n/…' (package.json › imports): bu dosya '@/' çözücüsü olmadan, düz Node ile de yüklenir (tests/security)
import { trCevirici, type Locale, type T } from '#i18n/cekirdek';
import { BICIM } from '#i18n/tr/ortak/bicim';

/**
 * Biçimleme. Dil verilmezse Türkçedir (eski çağrılar değişmez). Yalnız sayı/tarih üreten işlevler son parametrede `locale`,
 * metin de üretenler `t` alır; bileşenler ikisini de bağlayan `useFormat()` kullanır (hooks/use-format.ts).
 * Para birimi ve tutar ÇEVRİLMEZ; saat dilimi her dilde Europe/Istanbul.
 */
type Currency = 'TRY' | 'USD' | 'EUR';
type BicimT = T<typeof BICIM.tr>;
const TR = trCevirici(BICIM);

const ETIKET: Record<Locale, string> = { tr: 'tr-TR', en: 'en-GB' };

/** Biçimleyici dil (ve para birimi) başına bir kez kurulur */
const sayiBicimleri = new Map<string, Intl.NumberFormat>();
function sayi(locale: Locale, ad: string, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}:${ad}`;
  let f = sayiBicimleri.get(key);
  if (!f) sayiBicimleri.set(key, (f = new Intl.NumberFormat(ETIKET[locale], options)));
  return f;
}

export function formatPrice(price: number, currency: Currency = 'TRY', locale: Locale = 'tr'): string {
  // en-GB varsayılanı "TRY 4,500,000" yazar; dar simge ₺ verir. Türkçede bugünkü biçim aynen kalır.
  return sayi(locale, currency, { style: 'currency', currency, maximumFractionDigits: 0, ...(locale === 'tr' ? {} : { currencyDisplay: 'narrowSymbol' }) }).format(price);
}

export function formatListingPrice(price: number | null, currency: Currency, listingType: 'sale' | 'rent', t: BicimT = TR): string {
  if (price === null || price <= 0) return t('fiyatIcinArayin');
  const fiyat = formatPrice(price, currency, t.locale);
  return listingType === 'rent' ? t('aylikFiyat', { fiyat }) : fiyat;
}

export function formatNumber(n: number, locale: Locale = 'tr'): string {
  return sayi(locale, 'sayi').format(n);
}

/** Ondalıklı sayı (medyan, oran, gün); basamak sayısını çağıran belirler */
export function formatDecimal(n: number, options: Intl.NumberFormatOptions = { maximumFractionDigits: 1 }, locale: Locale = 'tr'): string {
  return n.toLocaleString(ETIKET[locale], options);
}

/** 55.6 → "%55,6"; İngilizcede "55.6%" */
export function formatPercent(yuzde: number, options?: Intl.NumberFormatOptions, locale: Locale = 'tr'): string {
  const sayi = formatDecimal(yuzde, options, locale);
  return locale === 'tr' ? `%${sayi}` : `${sayi}%`;
}

export function formatCompact(n: number, locale: Locale = 'tr'): string {
  const metin = sayi(locale, 'kisa', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  return locale === 'tr' ? metin : metin.toUpperCase(); // İngilizcede "3m" metre gibi okunur → "3M"
}

export function formatArea(m2: number | null | undefined, locale: Locale = 'tr'): string | null {
  if (!m2) return null;
  return `${formatNumber(m2, locale)} m²`;
}

export function formatBytes(bytes: number | null | undefined, locale: Locale = 'tr'): string {
  if (!bytes || bytes <= 0) return '0 KB';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toLocaleString(ETIKET[locale], { maximumFractionDigits: i >= 2 ? 1 : 0 })} ${units[i]}`;
}

const TZ = 'Europe/Istanbul';
const TARIH = {
  uzun: { day: 'numeric', month: 'long', year: 'numeric' },
  kisa: { day: '2-digit', month: '2-digit', year: 'numeric' },
  tarihSaat: { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' },
  saat: { hour: '2-digit', minute: '2-digit' },
  gun: { weekday: 'short', day: 'numeric', month: 'short' },
  gunAy: { day: 'numeric', month: 'short' },
  gunAdi: { weekday: 'short' },
  uzunGun: { weekday: 'long', day: 'numeric', month: 'long' },
  tamGun: { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' },
  ayYil: { month: 'long', year: 'numeric' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;
const tarihBicimleri = new Map<string, Intl.DateTimeFormat>();
function tarih(locale: Locale, ad: keyof typeof TARIH, value: string | Date): string {
  const key = `${locale}:${ad}`;
  let f = tarihBicimleri.get(key);
  if (!f) tarihBicimleri.set(key, (f = new Intl.DateTimeFormat(ETIKET[locale], { ...TARIH[ad], timeZone: TZ })));
  return f.format(new Date(value));
}

export function formatDate(value: string | Date, locale: Locale = 'tr'): string {
  return tarih(locale, 'uzun', value);
}

export function formatShortDate(value: string | Date, locale: Locale = 'tr'): string {
  return tarih(locale, 'kisa', value);
}

export function formatDateTime(value: string | Date, locale: Locale = 'tr'): string {
  return tarih(locale, 'tarihSaat', value);
}

export function formatTime(value: string | Date, locale: Locale = 'tr'): string {
  return tarih(locale, 'saat', value);
}

export function formatWeekday(value: string | Date, locale: Locale = 'tr'): string {
  return tarih(locale, 'gun', value);
}

/* Takvim ve görevler: "12 Ara" · "Pzt" · "14 Aralık Pazartesi" · "14 Aralık 2026 Pzt" · "Aralık 2026" */
export const formatDayMonth = (value: string | Date, locale: Locale = 'tr'): string => tarih(locale, 'gunAy', value);
export const formatWeekdayName = (value: string | Date, locale: Locale = 'tr'): string => tarih(locale, 'gunAdi', value);
export const formatLongDay = (value: string | Date, locale: Locale = 'tr'): string => tarih(locale, 'uzunGun', value);
export const formatFullDay = (value: string | Date, locale: Locale = 'tr'): string => tarih(locale, 'tamGun', value);
export const formatMonthYear = (value: string | Date, locale: Locale = 'tr'): string => tarih(locale, 'ayYil', value);

/** "Bugün", "Dün", "3 gün önce", "2 hafta önce" … */
export function formatRelativeDate(value: string | Date, now: Date = new Date(), t: BicimT = TR): string {
  const date = new Date(value);
  const days = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
  if (days <= 0) return t('bugun');
  if (days === 1) return t('dun');
  if (days < 7) return t('gunOnce', { n: days });
  if (days < 30) return t('haftaOnce', { n: Math.floor(days / 7) });
  if (days < 365) return t('ayOnce', { n: Math.floor(days / 30) });
  return formatDate(date, t.locale);
}

/**
 * Oda bilgisi. Türkçede verideki yazım ("3+1") aynen döner. İngilizcede 'dar' (kart, tablo, rozet, süzgeç) "3 bed + 1 living",
 * 'tam' "3 bedrooms + 1 living room"; "1+0" Studio, "5+" ucu açık seçenektir. Veri ve adres değeri değişmez.
 */
export function formatRooms(label: string | null | undefined, bicim: 'dar' | 'tam' = 'dar', t: BicimT = TR): string | null {
  if (!label) return null;
  const m = t.locale === 'tr' ? null : /^(\d+)\+(\d*)$/.exec(label.trim());
  if (!m) return label;
  const [oda, salon] = [Number(m[1]), Number(m[2])];
  if (oda === 1 && m[2] === '0') return t('oda.studyo');
  const acik = m[2] === ''; // "5+": tekil olamaz
  const yatak = bicim === 'tam' ? t('oda.yatak', { n: oda, arti: acik ? '+' : '' }) : t('oda.yatakDar', { n: oda, arti: acik ? '+' : '' });
  if (!salon) return yatak;
  return t('oda.tam', { yatak, salon: t(bicim === 'tam' ? 'oda.salon' : 'oda.salonDar', { n: salon }) });
}

export function yesNo(value: boolean | null | undefined, t: BicimT = TR): string | null {
  if (value === null || value === undefined) return null;
  return t(value ? 'evet' : 'hayir');
}

/** Türk telefon numarasını görüntüleme biçimine çevirir: 0 (532) 123 45 67; İngilizcede ülke koduyla +90 532 123 45 67 */
export function formatPhoneDisplay(raw: string | null | undefined, locale: Locale = 'tr'): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('90') && digits.length === 12 ? digits.slice(2) : digits.replace(/^0/, '');
  if (local.length !== 10) return raw;
  const [alan, a, b, c] = [local.slice(0, 3), local.slice(3, 6), local.slice(6, 8), local.slice(8)];
  return locale === 'tr' ? `0 (${alan}) ${a} ${b} ${c}` : `+90 ${alan} ${a} ${b} ${c}`;
}

/** E-posta adresini maskeler: a***@ornek.com */
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 1)}***@${domain}`;
}

/** Bütün biçimleyiciler, `t`nin diline bağlanmış olarak (bileşende `useFormat()`, sunucu eyleminde doğrudan) */
export const formatlar = (t: BicimT) => ({
  formatPrice: (price: number, currency?: Currency) => formatPrice(price, currency, t.locale),
  formatListingPrice: (price: number | null, currency: Currency, listingType: 'sale' | 'rent') => formatListingPrice(price, currency, listingType, t),
  formatNumber: (n: number) => formatNumber(n, t.locale),
  formatDecimal: (n: number, options?: Intl.NumberFormatOptions) => formatDecimal(n, options, t.locale),
  formatPercent: (yuzde: number, options?: Intl.NumberFormatOptions) => formatPercent(yuzde, options, t.locale),
  formatCompact: (n: number) => formatCompact(n, t.locale),
  formatArea: (m2: number | null | undefined) => formatArea(m2, t.locale),
  formatBytes: (bytes: number | null | undefined) => formatBytes(bytes, t.locale),
  formatDate: (value: string | Date) => formatDate(value, t.locale),
  formatShortDate: (value: string | Date) => formatShortDate(value, t.locale),
  formatDateTime: (value: string | Date) => formatDateTime(value, t.locale),
  formatTime: (value: string | Date) => formatTime(value, t.locale),
  formatWeekday: (value: string | Date) => formatWeekday(value, t.locale),
  formatDayMonth: (value: string | Date) => formatDayMonth(value, t.locale),
  formatWeekdayName: (value: string | Date) => formatWeekdayName(value, t.locale),
  formatLongDay: (value: string | Date) => formatLongDay(value, t.locale),
  formatFullDay: (value: string | Date) => formatFullDay(value, t.locale),
  formatMonthYear: (value: string | Date) => formatMonthYear(value, t.locale),
  formatRelativeDate: (value: string | Date, now?: Date) => formatRelativeDate(value, now, t),
  formatRooms: (label: string | null | undefined, bicim?: 'dar' | 'tam') => formatRooms(label, bicim, t),
  yesNo: (value: boolean | null | undefined) => yesNo(value, t),
  formatPhoneDisplay: (raw: string | null | undefined) => formatPhoneDisplay(raw, t.locale),
});
