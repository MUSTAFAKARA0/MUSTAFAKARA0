import Link from '@/components/common/site-link';
import { getT } from '#i18n';
import { FacebookIcon, InstagramIcon, LinkedinIcon, TikTokIcon, XIcon, YoutubeIcon } from '@/components/common/brand-icons';
import { Logo } from '@/components/brand/logo';
import { CookiePreferencesLink } from '@/components/common/cookie-consent';
import { getFormat } from '@/hooks/use-format';
import { ALT_BILGI } from '@/i18n/tr/site/alt-bilgi';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { MENU } from '@/i18n/tr/site/menu';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { safeExternalHref } from '@/lib/safe-url';
import { formatOpeningHours, parseOpeningHours } from '@/modules/content/hours';
import { brandingUrl } from '@/modules/media/variants';
import type { Tenant } from '@/platform/tenant/tenant';
import type { SiteView } from '@/site-config/load';
import { altBilgiDili } from '@/site-config/ingilizce';
import { isHrefAvailable } from '@/site-config/nav';

/**
 * Footer desenlerinin ORTAK verisi (D7.4): sütunlar, iletişim, sosyal medya, yasal bağlantılar
 * ve çerez tercihleri — mevcut SiteFooter ile AYNI kurallar (KARAY Web Sitesi Yönetimi › Footer
 * ayarları; yoksa varsayılan sütunlar). Desenler yalnızca yerleşimi değiştirir.
 */
export interface FooterPatternInput {
  tenant: Tenant;
  view: SiteView;
  hasBlog: boolean;
  regions: { slug: string; name: string }[];
}

export interface FooterLink {
  href: string;
  label: string;
  dil?: 'tr';
  external?: boolean;
}

export function footerModel({ tenant, view, hasBlog, regions }: FooterPatternInput) {
  const t = getT(ALT_BILGI);
  const m = getT(MENU);
  const { formatPhoneDisplay } = getFormat();
  const s = tenant.settings;
  const f = view.config.footer;
  const available = (href: string) => isHrefAvailable(href, view, hasBlog);
  const columns: { id: string; title: string; dil?: 'tr'; links: FooterLink[] }[] = f.columns?.length
    ? f.columns.map((c) => ({
        id: c.id,
        title: c.title,
        dil: c.dil,
        links: c.links.filter((l) => l.visible && available(l.href)).map((l) => ({ href: l.href, label: l.label, dil: l.dil, external: /^https?:/.test(l.href) })),
      }))
    : [
        {
          id: 'ilanlar',
          title: m('ilanlar'),
          links: [
            { href: '/satilik-daire', label: m('satilikDaire') },
            { href: '/kiralik-daire', label: m('kiralikDaire') },
            { href: '/satilik-villa', label: m('satilikVilla') },
            { href: '/arsa', label: m('arsa') },
            { href: '/ticari', label: m('ticari') },
            { href: '/ilanlar', label: m('tumIlanlar') },
          ],
        },
        { id: 'bolgeler', title: m('bolgeler'), links: [...regions.slice(0, 6).map((r) => ({ href: `/bolgeler/${r.slug}`, label: r.name })), { href: '/bolgeler', label: m('tumBolgeler') }].filter((l) => available(l.href)) },
        {
          id: 'kurumsal',
          title: m('kurumsal'),
          links: [
            { href: '/hakkimizda', label: m('hakkimizda') },
            { href: '/hizmetlerimiz', label: m('hizmetlerimiz') },
            { href: '/degerleme', label: m('degerleme') },
            ...(hasBlog ? [{ href: '/blog', label: m('rehber') }] : []),
            { href: '/iletisim', label: m('iletisim') },
          ].filter((l) => available(l.href)),
        },
      ];
  const socials = [
    { href: s.instagram_url, label: 'Instagram', Icon: InstagramIcon },
    { href: s.facebook_url, label: 'Facebook', Icon: FacebookIcon },
    { href: s.x_url, label: 'X', Icon: XIcon },
    { href: s.youtube_url, label: 'YouTube', Icon: YoutubeIcon },
    { href: s.linkedin_url, label: 'LinkedIn', Icon: LinkedinIcon },
    { href: s.tiktok_url, label: 'TikTok', Icon: TikTokIcon },
  ]
    // M-01: yalnız http(s) adresi bağlantı olur; başka şema (javascript:, data:…) hiç gösterilmez
    .map((x) => ({ ...x, href: safeExternalHref(x.href) }))
    .filter((x): x is { href: string; label: string; Icon: typeof InstagramIcon } => Boolean(x.href));
  const logoUrl = brandingUrl(s.logo_url);
  const lightFooter = view.style.footer === 'light';
  return {
    s,
    f,
    columns,
    socials: f.showSocial ? socials : [],
    phone: f.showContact ? telHref(s.phone) : null,
    phoneLabel: f.showContact && s.phone ? formatPhoneDisplay(s.phone) : null,
    whatsapp: f.showContact && view.features.whatsapp ? whatsappHref(s.whatsapp ?? s.phone, getT(CERCEVE)('whatsappMesaj')) : null,
    email: f.showContact ? s.email : null,
    address: f.showContact ? [s.address_line, s.address_district, s.address_city].filter(Boolean).join(', ') || null : null,
    hours: f.showHours ? formatOpeningHours(parseOpeningHours(s.opening_hours)) : [],
    about: f.about ?? s.tagline ?? s.description,
    aboutDili: altBilgiDili(view.config, t.locale),
    contactHref: available('/iletisim') ? '/iletisim' : null,
    // P0-8: yetki belgesi numarası (varsa) her sayfanın alt bilgisinde, ilan sayfaları dahil
    copyright: `© ${new Date().getFullYear()} ${f.copyright ?? t('haklar', { ad: s.legal_name ?? s.display_name })}${s.license_no ? ` · ${t('yetkiBelgesi', { no: s.license_no })}` : ''}`,
    logo: (className?: string) => (
      // Koyu/marka zeminde logo açık bir plaka üzerinde (mevcut footer ile aynı kural)
      <span className={logoUrl && !lightFooter ? 'inline-flex max-w-full min-w-0 rounded-2xl bg-white px-3.5 py-2.5 shadow-sm' : 'inline-flex max-w-full min-w-0'}>
        <Logo name={s.display_name} logoUrl={logoUrl} tone={logoUrl && !lightFooter ? 'dark' : 'light'} size="footer" display={view.config.header.brand} className={className ?? 'max-w-full'} />
      </span>
    ),
  };
}
export type FooterModel = ReturnType<typeof footerModel>;

export const LEGAL_LINKS = [
  { href: '/kvkk', label: 'kvkk' },
  { href: '/gizlilik-politikasi', label: 'gizlilik' },
  { href: '/cerez-politikasi', label: 'cerezler' },
  { href: '/kullanim-kosullari', label: 'kosullar' },
] as const;

export function FooterLinkItem({ l, className }: { l: FooterLink; className?: string }) {
  return l.external ? (
    <a href={l.href} target="_blank" rel="noopener noreferrer" className={className} lang={l.dil}>
      {l.label}
    </a>
  ) : (
    <Link href={l.href} className={className} lang={l.dil}>
      {l.label}
    </Link>
  );
}

/** Yasal satır: telif + yasal sayfalar + çerez tercihleri (her footer deseninde zorunlu) */
export function LegalRow({ m, className }: { m: FooterModel; className?: string }) {
  const t = getT(MENU);
  return (
    <div className={className}>
      <p>{m.copyright}</p>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {LEGAL_LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} hrefLang={t.locale === 'tr' ? undefined : 'tr'} className="hover:text-inverse-foreground">
              {t(l.label)}
            </Link>
          </li>
        ))}
        <li>
          <CookiePreferencesLink className="hover:text-inverse-foreground" />
        </li>
      </ul>
    </div>
  );
}

export function SocialList({ m, className }: { m: FooterModel; className?: string }) {
  if (!m.socials.length) return null;
  return (
    <ul className={className ?? 'flex flex-wrap gap-2'} aria-label={getT(ALT_BILGI)('sosyalMedya')}>
      {m.socials.map(({ href, label, Icon }) => (
        <li key={label}>
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="kp-ftr-social">
            <Icon className="size-[18px]" />
          </a>
        </li>
      ))}
    </ul>
  );
}
