import Image from 'next/image';
import emblem from '@/platform/branding/assets/karays-amblem.webp';
import { KaroMascot } from '@/components/brand/karo-mascot';
import { AuthFrame, authStyles } from '@/components/panel/auth-frame';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { PLATFORM_BRAND, PLATFORM_SCOPE, platformThemeCss } from '@/platform/branding/platform-brand';
import { platformFont } from '@/platform/branding/platform-font';

/** Konsolun gerçek bölümleri (platform-nav ile aynı yollar ve sıra): paneldeki konsol menüsü önizlemesi; sayı/yorum yok */
const SECTIONS: Array<{ label: string; path: string; hi?: boolean }> = [
  { label: 'Organizasyonlar', path: '/organizasyonlar', hi: true },
  { label: 'Web Siteleri', path: '/siteler' },
  { label: 'KARAYS talepleri', path: '/talepler' },
  { label: 'Planlar ve abonelikler', path: '/planlar' },
  { label: 'Tüm kullanıcılar', path: '/kullanicilar' },
  { label: 'Sistem kayıtları', path: '/kayitlar' },
  { label: 'KARAYS ayarları', path: '/ayarlar' },
];

/**
 * KARAY platform girişi / şifre / doğrulama sayfalarının çerçevesi (UI-09; APEX + SIGNATURE 2027): KARAYS markası (gerçek logo) ve
 * yazı tipi; ofis markası kullanılmaz. Lacivert panel: konsolun lacivert menüsünün önizlemesi (gerçek bölümler) + "Yalnız KARAYS
 * ekibi" damgası.
 * (Ofis paneli için AuthCard.) KARO yalnız geniş ekranda paftanın köşesindedir (dar ekranda form öncelikli, gösterilmez ve indirilmez).
 */
export function PlatformAuthCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className={`${PLATFORM_SCOPE} ${platformFont.className} min-h-dvh bg-background`}>
      <style href="platform-theme" precedence="high">
        {platformThemeCss(platformFont.style.fontFamily, platformFont.displayFamily)}
      </style>
      <AuthFrame
        family="platform"
        brand={<PlatformWordmark height={56} />}
        title={title}
        description={description}
        footer={
          <span>
            {PLATFORM_BRAND.name} · {PLATFORM_BRAND.product}
          </span>
        }
        panel={
          <div className={authStyles.panelIn}>
            <div className={authStyles.lrow} data-au-tile>
              <p className={authStyles.label}>Platform konsolu</p>
              <p className={`${authStyles.stamp} ${authStyles.stampP}`}>Yalnız KARAYS ekibi</p>
            </div>
            <div className={authStyles.console} data-au-tile>
              <div className={authStyles.consoleTop}>
                <Image src={emblem} alt="" width={28} height={30} sizes="28px" />
                <b>{PLATFORM_BRAND.consoleName}</b>
              </div>
              <ul className={authStyles.tiles}>
                {SECTIONS.map((p) => (
                  <li key={p.path} className={`${authStyles.parcel} ${p.hi ? authStyles.parcelHi : ''}`}>
                    <b>{p.label}</b>
                    <small>/platform{p.path}</small>
                  </li>
                ))}
              </ul>
            </div>
            <div className={authStyles.base} data-au-tile>
              <p className={authStyles.cart}>
                {PLATFORM_BRAND.name} · {PLATFORM_BRAND.product}
              </p>
              {/* KARO: geniş ekranda panel köşesinde karşılar (dekoratif, alt=""); dar ekranda panel gösterilmez, indirilmez */}
              <KaroMascot width={140} className={authStyles.karo} />
            </div>
          </div>
        }
      >
        {children}
      </AuthFrame>
    </div>
  );
}
