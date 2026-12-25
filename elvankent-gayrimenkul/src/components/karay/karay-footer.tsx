import Link from 'next/link';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { CookiePreferencesLink } from '@/components/common/cookie-consent';
import { KARAY_SECTIONS } from '@/components/karay/content';
import { KARAY_LEADS_OPEN } from '@/modules/karay/availability';
import { KARAY_LEGAL_LINKS } from '@/modules/karay/legal-public';
import type { KarayProfile } from '@/modules/karay/profile';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

/**
 * KARAYS alt bilgisi: logo, ürün açıklaması, bağlantılar, yasal metinler. Kiracı sitelerinin alt
 * bilgisinden tamamen ayrıdır. Sosyal medya ve iletişim bilgileri yalnızca Platform › KARAY ayarları'nda girildiyse gösterilir.
 */
export function KarayFooter({ profile }: { profile: KarayProfile }) {
  const contact = [
    profile.email && { label: profile.email, href: `mailto:${profile.email}` },
    profile.phone && { label: profile.phone, href: `tel:${profile.phone.replace(/[^+0-9]/g, '')}` },
  ].filter(Boolean) as { label: string; href: string }[];
  return (
    <footer className="ky-ft">
      <div className="ky-wrap ky-ft__in">
        <div className="ky-ft__brand">
          <PlatformWordmark height={32} />
          <p>
            {PLATFORM_BRAND.name}, emlak ofisleri için bir yazılım platformudur. Emlak ofisi değildir; ilan sahibi değildir.
          </p>
          {(contact.length > 0 || profile.address || profile.city) && (
            <div className="ky-ft__contact">
              {contact.map((c) => (
                <a key={c.href} href={c.href}>
                  {c.label}
                </a>
              ))}
              {(profile.address || profile.city) && <span>{[profile.address, profile.city].filter(Boolean).join(', ')}</span>}
            </div>
          )}
        </div>
        <nav className="ky-ft__nav" aria-label={`${PLATFORM_BRAND.name} alt menü`}>
          <p className="ky-ft__h">Gezinme</p>
          <ul>
            {KARAY_SECTIONS.map((l) => (
              <li key={l.href}>
                <a href={l.href}>{l.label}</a>
              </li>
            ))}
            {KARAY_LEADS_OPEN && (
              <li>
                <a href="/karay#bilgi">Bilgi al</a>
              </li>
            )}
            <li>
              <Link href="/admin/giris" prefetch={false}>
                Müşteri girişi
              </Link>
            </li>
          </ul>
        </nav>
        <nav className="ky-ft__nav" aria-label="Yasal">
          <p className="ky-ft__h">Yasal</p>
          <ul>
            {KARAY_LEGAL_LINKS.map((l) => (
              <li key={l.slug}>
                <Link href={`/karay/yasal/${l.slug}`} prefetch={false}>{l.title}</Link>
              </li>
            ))}
            <li>
              <CookiePreferencesLink />
            </li>
            {profile.socials.map((s) => (
              <li key={s.href}>
                <a href={s.href} target="_blank" rel="noopener noreferrer">
                  {s.label}
                  <span className="sr-only"> (yeni sekmede açılır)</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ky-ft__bar">
          <p className="ky-ft__fine ky-mono">
            © {new Date().getFullYear()} {profile.companyName} · Gayrimenkul Teknolojileri · Emlak ofisleri için beyaz etiketli (white-label) SaaS platformu · Ürün görselleri gerçek ekran görüntüleri ya da arayüz çizimleridir; veriler örnektir
          </p>
        </div>
      </div>
    </footer>
  );
}
