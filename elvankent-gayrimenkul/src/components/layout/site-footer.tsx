import Link from '@/components/common/site-link';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { getT } from '#i18n';
import {
  FacebookIcon,
  InstagramIcon,
  LinkedinIcon,
  TikTokIcon,
  WhatsAppIcon,
  XIcon,
  YoutubeIcon,
} from '@/components/common/brand-icons';
import { Logo } from '@/components/brand/logo';
import { CookiePreferencesLink } from '@/components/common/cookie-consent';
import { OfisMetni } from '@/components/content/ofis-metni';
import { getFormat } from '@/hooks/use-format';
import { ALT_BILGI } from '@/i18n/tr/site/alt-bilgi';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { MENU } from '@/i18n/tr/site/menu';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { safeExternalHref } from '@/lib/safe-url';
import { formatOpeningHours, parseOpeningHours } from '@/modules/content/hours';
import { brandingUrl } from '@/modules/media/variants';
import type { Tenant } from '@/platform/tenant/tenant';
import { altBilgiDili } from '@/site-config/ingilizce';
import { isHrefAvailable } from '@/site-config/nav';
import { cn } from '@/lib/utils';
import type { SiteView } from '@/site-config/load';

interface FooterRegion {
  slug: string;
  name: string;
}

export function SiteFooter({ tenant, regions, hasBlog, view }: { tenant: Tenant; regions: FooterRegion[]; hasBlog: boolean; view: SiteView }) {
  const t = getT(ALT_BILGI);
  const m = getT(MENU);
  const { formatPhoneDisplay } = getFormat();
  const s = tenant.settings;
  const f = view.config.footer;
  const footerStyle = view.style.footer;
  const logo = brandingUrl(s.logo_url);
  const available = (href: string) => isHrefAvailable(href, view, hasBlog);
  const phone = telHref(s.phone);
  const wa = view.features.whatsapp ? whatsappHref(s.whatsapp ?? s.phone, getT(CERCEVE)('whatsappMesaj')) : null;
  const address = [s.address_line, s.address_district, s.address_city].filter(Boolean).join(', ');
  const hours = formatOpeningHours(parseOpeningHours(s.opening_hours));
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

  const listingLinks = [
    { href: '/satilik-daire', label: m('satilikDaire') },
    { href: '/kiralik-daire', label: m('kiralikDaire') },
    { href: '/satilik-villa', label: m('satilikVilla') },
    { href: '/arsa', label: m('arsa') },
    { href: '/ticari', label: m('ticari') },
    { href: '/ilanlar', label: m('tumIlanlar') },
  ];
  const companyLinks = [
    { href: '/hakkimizda', label: m('hakkimizda') },
    { href: '/hizmetlerimiz', label: m('hizmetlerimiz') },
    { href: '/degerleme', label: m('degerleme') },
    ...(hasBlog ? [{ href: '/blog', label: m('rehber') }] : []),
    { href: '/iletisim', label: m('iletisim') },
  ];
  const legalLinks = [
    { href: '/kvkk', label: m('kvkk') },
    { href: '/gizlilik-politikasi', label: m('gizlilik') },
    { href: '/cerez-politikasi', label: m('cerezler') },
    { href: '/kullanim-kosullari', label: m('kosullar') },
  ];

  // Footer sütunları: KARAY Web Sitesi Yönetimi'nden (Footer) veya varsayılan
  const columns: { id: string; title: string; dil?: 'tr'; links: { href: string; label: string; dil?: 'tr'; external?: boolean }[] }[] = f.columns?.length
    ? f.columns.map((c) => ({
        id: c.id,
        title: c.title,
        dil: c.dil,
        links: c.links.filter((l) => l.visible && available(l.href)).map((l) => ({ href: l.href, label: l.label, dil: l.dil, external: /^https?:/.test(l.href) })),
      }))
    : [
        { id: 'ilanlar', title: m('ilanlar'), links: listingLinks },
        { id: 'bolgeler', title: m('bolgeler'), links: [...regions.slice(0, 6).map((r) => ({ href: `/bolgeler/${r.slug}`, label: r.name })), { href: '/bolgeler', label: m('tumBolgeler') }].filter((l) => available(l.href)) },
        { id: 'kurumsal', title: m('kurumsal'), links: companyLinks.filter((l) => available(l.href)) },
      ];
  const about = f.about ?? s.tagline ?? s.description;

  const heading = 'mb-4 text-[12px] font-bold tracking-[0.14em] text-inverse-foreground/80 uppercase';
  const linkClass = 'text-[14.5px] text-inverse-foreground/90 transition-colors hover:text-inverse-foreground';

  const layout = view.style.footerLayout;
  // İletişim öncelikli düzende iletişim bilgileri üstteki bantta; marka sütununda tekrarlanmaz
  const contactBand = layout === 'contact' && f.showContact && Boolean((phone && s.phone) || wa || s.email || address);
  const showContactList = f.showContact && !contactBand;

  const brand = (
    <div className="max-w-sm min-w-0">
      {/* Koyu/marka zeminde logo açık bir plaka üzerinde: koyu renkli logolar kaybolmaz */}
      <div className={cn('inline-flex max-w-full min-w-0', logo && footerStyle !== 'light' && 'rounded-2xl bg-white px-3.5 py-2.5 shadow-sm')}>
        <Logo name={s.display_name} logoUrl={logo} tone={logo && footerStyle !== 'light' ? 'dark' : 'light'} size="footer" display={view.config.header.brand} className="max-w-full" />
      </div>
      {about && <p className="mt-5 text-[14.5px] leading-relaxed text-inverse-foreground/85" lang={altBilgiDili(view.config, t.locale)}>{about}</p>}
      <ul className={cn('mt-6 space-y-2.5 text-[14.5px] text-inverse-foreground/80', !showContactList && !f.showHours && 'hidden')}>
        {showContactList && phone && s.phone && (
          <li>
            <a href={phone} className="flex items-center gap-2.5 hover:text-inverse-foreground">
              <Phone className="size-4 text-inverse-foreground/50" aria-hidden /> <span className="numeric">{formatPhoneDisplay(s.phone)}</span>
            </a>
          </li>
        )}
        {showContactList && wa && (
          <li>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 hover:text-inverse-foreground">
              <WhatsAppIcon className="size-4 text-inverse-foreground/50" /> {t('whatsappIleYazin')}
            </a>
          </li>
        )}
        {showContactList && s.email && (
          <li>
            <a href={`mailto:${s.email}`} className="flex items-center gap-2.5 break-all hover:text-inverse-foreground">
              <Mail className="size-4 shrink-0 text-inverse-foreground/50" aria-hidden /> {s.email}
            </a>
          </li>
        )}
        {showContactList && address && (
          <li className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 size-4 shrink-0 text-inverse-foreground/50" aria-hidden /> <span>{address}</span>
          </li>
        )}
        {f.showHours && (hours.length > 0 || s.working_hours_note) && (
          <li className="flex items-start gap-2.5">
            <Clock className="mt-0.5 size-4 shrink-0 text-inverse-foreground/50" aria-hidden />
            <span>
              {hours.map((h) => (
                <span key={h} className="block">
                  {h}
                </span>
              ))}
              {s.working_hours_note && <span className="block text-inverse-foreground/80"><OfisMetni>{s.working_hours_note}</OfisMetni></span>}
            </span>
          </li>
        )}
      </ul>
      {f.showSocial && socials.length > 0 && (
        <ul className="mt-6 flex flex-wrap gap-2" aria-label={t('sosyalMedya')}>
          {socials.map(({ href, label, Icon }) => (
            <li key={label}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
                className="flex size-10 items-center justify-center rounded-xl bg-inverse-foreground/8 text-inverse-foreground/80 transition hover:bg-inverse-foreground/15 hover:text-inverse-foreground"
              >
                <Icon className="size-[18px]" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  const navs = (
    <>
      {columns.map((c) => (
        <nav key={c.id} aria-label={c.title} lang={c.dil}>
          <h2 className={heading}>{c.title}</h2>
          <ul className="space-y-2.5">
            {c.links.map((l) => (
              <li key={l.href + l.label}>
                {l.external ? (
                  <a href={l.href} target="_blank" rel="noopener noreferrer" className={linkClass} lang={l.dil}>
                    {l.label}
                  </a>
                ) : (
                  <Link href={l.href} className={linkClass} lang={l.dil}>
                    {l.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </>
  );
  const bottom = (
    <div className="border-t border-inverse-foreground/10">
      <div className="container-page flex flex-col gap-4 py-6 text-[13px] text-inverse-foreground/80 md:flex-row md:items-center md:justify-between">
        <p>
          © {new Date().getFullYear()} {f.copyright ?? t('haklar', { ad: s.legal_name ?? s.display_name })}
          {s.license_no ? <span data-testid="license-no">{` · ${t('yetkiBelgesi', { no: s.license_no })}`}</span> : null}
        </p>
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {legalLinks.map((l) => (
            <li key={l.href}>
              <Link href={l.href} hrefLang={t.locale === 'tr' ? undefined : 'tr'} className="hover:text-inverse-foreground">
                {l.label}
              </Link>
            </li>
          ))}
          <li>
            <CookiePreferencesLink className="hover:text-inverse-foreground" />
          </li>
        </ul>
      </div>
    </div>
  );

  // Minimal: tek satır — marka, satır içi menü, sosyal bağlantılar; ardından yasal satır
  if (layout === 'minimal') {
    const inline = columns.flatMap((c) => c.links).slice(0, 8);
    return (
      <footer className="site-footer bg-surface-inverse text-inverse-foreground">
        <div className="container-page flex flex-col gap-8 py-12 lg:flex-row lg:items-center lg:justify-between lg:py-14">
          <div className={cn('inline-flex max-w-full min-w-0', logo && footerStyle !== 'light' && 'rounded-2xl bg-white px-3.5 py-2.5 shadow-sm')}>
            <Logo name={s.display_name} logoUrl={logo} tone={logo && footerStyle !== 'light' ? 'dark' : 'light'} size="footer" display={view.config.header.brand} className="max-w-full" />
          </div>
          <nav aria-label={t('altMenu')}>
            <ul className="flex flex-wrap gap-x-6 gap-y-3">
              {inline.map((l, i) => (
                <li key={`${i}-${l.href}`}>
                  {l.external ? (
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className={linkClass} lang={l.dil}>
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href} className={linkClass} lang={l.dil}>
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          {f.showSocial && socials.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t('sosyalMedya')}>
              {socials.map(({ href, label, Icon }) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="flex size-10 items-center justify-center rounded-full bg-inverse-foreground/8 text-inverse-foreground/80 transition hover:bg-inverse-foreground/15 hover:text-inverse-foreground">
                    <Icon className="size-[18px]" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        {((f.showContact && (s.phone || s.email || address)) || (f.showHours && hours.length > 0)) && (
          <div className="container-page pb-10">
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-inverse-foreground/85">
              {f.showContact && phone && s.phone && (
                <li>
                  <a href={phone} className="numeric inline-flex items-center gap-2 hover:text-inverse-foreground">
                    <Phone className="size-4 text-inverse-foreground/50" aria-hidden /> {formatPhoneDisplay(s.phone)}
                  </a>
                </li>
              )}
              {f.showContact && s.email && (
                <li>
                  <a href={`mailto:${s.email}`} className="inline-flex items-center gap-2 break-all hover:text-inverse-foreground">
                    <Mail className="size-4 shrink-0 text-inverse-foreground/50" aria-hidden /> {s.email}
                  </a>
                </li>
              )}
              {f.showContact && address && (
                <li className="inline-flex items-center gap-2">
                  <MapPin className="size-4 shrink-0 text-inverse-foreground/50" aria-hidden /> {address}
                </li>
              )}
              {f.showHours && hours[0] && (
                <li className="inline-flex items-center gap-2">
                  <Clock className="size-4 shrink-0 text-inverse-foreground/50" aria-hidden /> {hours[0]}
                </li>
              )}
            </ul>
          </div>
        )}
        {bottom}
      </footer>
    );
  }

  return (
    <footer className="site-footer bg-surface-inverse text-inverse-foreground">
      {contactBand && (
        <div className="border-b border-inverse-foreground/10">
          <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-8 py-12 lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-16 lg:py-16">
            <div>
              <p className={heading}>{t('iletisim')}</p>
              <h2 className="font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.05] tracking-[-0.01em] text-balance text-inverse-foreground">{t('konusalim')}</h2>
            </div>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
              {phone && s.phone && (
                <li>
                  <a href={phone} className="group flex items-center justify-between gap-3 rounded-2xl bg-inverse-foreground/8 px-5 py-4 transition hover:bg-inverse-foreground/14">
                    <span>
                      <span className="block text-[12px] font-semibold tracking-[0.12em] text-inverse-foreground uppercase">{t('telefon')}</span>
                      <span className="numeric mt-0.5 block text-[17px] font-semibold">{formatPhoneDisplay(s.phone)}</span>
                    </span>
                    <Phone className="size-5 text-inverse-foreground/60 transition-transform group-hover:-rotate-12" aria-hidden />
                  </a>
                </li>
              )}
              {wa && (
                <li>
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="group flex items-center justify-between gap-3 rounded-2xl bg-inverse-foreground/8 px-5 py-4 transition hover:bg-inverse-foreground/14">
                    <span>
                      <span className="block text-[12px] font-semibold tracking-[0.12em] text-inverse-foreground uppercase">WhatsApp</span>
                      <span className="mt-0.5 block text-[17px] font-semibold">{t('mesajYazin')}</span>
                    </span>
                    <WhatsAppIcon className="size-5 text-inverse-foreground/60" />
                  </a>
                </li>
              )}
              {address && (
                <li className={cn(!s.email && 'sm:col-span-2')}>
                  <div className="flex h-full items-center justify-between gap-3 rounded-2xl bg-inverse-foreground/8 px-5 py-4">
                    <span className="min-w-0">
                      <span className="block text-[12px] font-semibold tracking-[0.12em] text-inverse-foreground uppercase">{t('ofis')}</span>
                      <span className="mt-0.5 block text-[15px] font-semibold">{address}</span>
                    </span>
                    <MapPin className="size-5 shrink-0 text-inverse-foreground/60" aria-hidden />
                  </div>
                </li>
              )}
              {s.email && (
                <li className={cn(!address && 'sm:col-span-2')}>
                  <a href={`mailto:${s.email}`} className="group flex items-center justify-between gap-3 rounded-2xl bg-inverse-foreground/8 px-5 py-4 transition hover:bg-inverse-foreground/14">
                    <span className="min-w-0">
                      <span className="block text-[12px] font-semibold tracking-[0.12em] text-inverse-foreground uppercase">{t('eposta')}</span>
                      <span className="mt-0.5 block break-all text-[17px] font-semibold sm:truncate">{s.email}</span>
                    </span>
                    <Mail className="size-5 shrink-0 text-inverse-foreground/60" aria-hidden />
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
      {layout === 'classic' && (
        // Klasik düzen (2027): ofisin adı büyük yazıyla alt bilginin başlığıdır; yanında doğrudan iletişim
        <div className="ftr-banner border-b border-inverse-foreground/10">
          <div className="container-page flex flex-col gap-6 py-12 lg:flex-row lg:items-end lg:justify-between lg:gap-12 lg:py-16">
            <p className="max-w-3xl font-display text-[clamp(2.1rem,5.2vw,4.25rem)] leading-[1.02] tracking-[-0.02em] text-balance text-inverse-foreground">{s.display_name}</p>
            <div className="flex flex-wrap gap-3">
              {f.showContact && phone && s.phone && (
                <a href={phone} className="numeric inline-flex min-h-12 items-center gap-2 rounded-full bg-inverse-foreground px-6 text-[15px] font-semibold text-surface-inverse transition-opacity hover:opacity-90">
                  <Phone className="size-4" aria-hidden /> {formatPhoneDisplay(s.phone)}
                </a>
              )}
              {available('/iletisim') && (
                <Link href="/iletisim" className="inline-flex min-h-12 items-center rounded-full border border-inverse-foreground/35 px-6 text-[15px] font-semibold text-inverse-foreground transition-colors hover:border-inverse-foreground">
                  {t('iletisimFormu')}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
      <div className={cn('container-page grid gap-12 py-14 md:grid-cols-2 lg:py-20', columns.length >= 3 ? 'lg:grid-cols-[1.4fr_1fr_1fr_1fr]' : 'lg:grid-cols-[1.4fr_1fr_1fr]')}>
        {brand}
        {navs}
      </div>
      {bottom}
    </footer>
  );
}
