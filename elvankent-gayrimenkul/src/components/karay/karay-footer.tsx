import Link from 'next/link';
import { getT } from '#i18n';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { CookiePreferencesLink } from '@/components/common/cookie-consent';
import { KARAY_BOLUMLERI } from '@/components/karay/bolumler';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { karayAnaYol } from '@/i18n/karay-dil';
import { KARAY_MENU } from '@/i18n/tr/karay/menu';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { KARAY_LEGAL } from '@/modules/karay/legal';
import type { KarayProfile } from '@/modules/karay/profile';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

/**
 * KARAYS alt bilgisi: logo, ürün açıklaması, bağlantılar, yasal metinler. Kiracı sitelerinin alt
 * bilgisinden tamamen ayrıdır. Sosyal medya ve iletişim bilgileri yalnızca Platform › KARAY ayarları'nda girildiyse gösterilir.
 */
export function KarayFooter({ profile }: { profile: KarayProfile }) {
  const t = getT(KARAY_TANITIM);
  const tMenu = getT(KARAY_MENU);
  const ana = karayAnaYol(t.locale);
  const yasalAdlari: Record<string, string> = t.locale === 'tr' ? {} : etiketHaritasi(KARAY_TANITIM, 'yasal', t);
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
            {t('altTanim', { marka: PLATFORM_BRAND.name })}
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
        <nav className="ky-ft__nav" aria-label={t('altMenu', { marka: PLATFORM_BRAND.name })}>
          <p className="ky-ft__h">{t('gezinme')}</p>
          <ul>
            {KARAY_BOLUMLERI.map((b) => (
              <li key={b}>
                <a href={`${ana}#${b}`}>{tMenu(`bolum.${b}`)}</a>
              </li>
            ))}
            <li>
              <a href={`${ana}#bilgi`}>{tMenu('bilgiAl')}</a>
            </li>
            <li>
              <Link href="/admin/giris" prefetch={false}>
                {tMenu('musteriGirisi')}
              </Link>
            </li>
          </ul>
        </nav>
        <nav className="ky-ft__nav" aria-label={t('yasal')}>
          <p className="ky-ft__h">{t('yasal')}</p>
          <ul>
            {KARAY_LEGAL.map((l) => (
              <li key={l.slug}>
                <Link href={`/karay/yasal/${l.slug}`} prefetch={false} {...(t.locale !== 'tr' && { hrefLang: 'tr' })}>
                  {yasalAdlari[l.slug] ?? l.title}
                </Link>
              </li>
            ))}
            <li>
              <CookiePreferencesLink />
            </li>
            {profile.socials.map((s) => (
              <li key={s.href}>
                <a href={s.href} target="_blank" rel="noopener noreferrer">
                  {s.label}
                  <span className="sr-only"> {t('yeniSekme')}</span>
                </a>
              </li>
            ))}
          </ul>
          {/* Yasal metinler çevrilmez */}
          {t.locale !== 'tr' && <p className="ky-note">{t('resmiMetin')}</p>}
        </nav>
        <div className="ky-ft__bar">
          <p className="ky-ft__fine ky-mono">
            {t('altSatir', { yil: new Date().getFullYear(), sirket: profile.companyName })}
          </p>
        </div>
      </div>
    </footer>
  );
}
