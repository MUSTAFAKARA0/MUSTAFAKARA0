import { getT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { KONSOL_GIRIS } from '@/i18n/tr/konsol/giris';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import Image from 'next/image';
import emblem from '@/platform/branding/assets/karays-amblem.webp';
import { GIRIS_MODULLERI } from '@/i18n/panel-moduller';
import { KonsolDilSecimi } from '@/components/panel/konsol-dil-secimi';
import { KaroMascot } from '@/components/brand/karo-mascot';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AuthFrame, authStyles } from '@/components/panel/auth-frame';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { panelDiliAcik } from '@/platform/auth/panel-dili';
import { PLATFORM_BRAND, PLATFORM_SCOPE, platformThemeCss } from '@/platform/branding/platform-brand';
import { platformFont } from '@/platform/branding/platform-font';

/** Konsolun gerçek bölümleri (platform-nav ile aynı yollar): pafta parselleri; sayı/yorum yok */
const PARCELS = (t: T<typeof KONSOL_KABUK.tr>): Array<{ label: string; path: string; span: 's2' | 's3' | 's4'; hi?: boolean }> => [
  { label: t('bolum.organizasyonlar'), path: '/organizasyonlar', span: 's3', hi: true },
  { label: t('bolum.siteler'), path: '/siteler', span: 's3' },
  { label: t('bolum.kullanicilar'), path: '/kullanicilar', span: 's2' },
  { label: t('bolum.planlar'), path: '/planlar', span: 's2' },
  { label: t('bolum.talepler'), path: '/talepler', span: 's2' },
  { label: t('bolum.kayitlar'), path: '/kayitlar', span: 's4' },
  { label: t('bolum.ayarlar'), path: '/ayarlar', span: 's2' },
];

/**
 * KARAY platform girişi / şifre / doğrulama sayfalarının çerçevesi (UI-09, Gün Işığı): KARAYS markası (gerçek logo) ve
 * yazı tipi; ofis markası kullanılmaz. Sağ pafta: konsol bölümleri kesik köşeli parsel olarak + "Yalnız KARAYS ekibi" damgası.
 * `dilDonusu`: dil seçiminden sonra dönülecek sayfa; verilmezse seçici çizilmez. (Ofis paneli için AuthCard.) KARO yalnız geniş ekranda paftanın köşesindedir (dar ekranda form öncelikli, gösterilmez ve indirilmez).
 */
export function PlatformAuthCard({ title, description, dilDonusu, children }: { title: string; description?: string; dilDonusu?: string; children: React.ReactNode }) {
  const [t, g] = [getT(KONSOL_KABUK), getT(KONSOL_GIRIS)];
  return (
    <div className={`${PLATFORM_SCOPE} ${platformFont.className} min-h-dvh bg-background`}>
      <style href="platform-theme" precedence="high">
        {platformThemeCss(platformFont.style.fontFamily)}
      </style>
      <AuthFrame
        family="platform"
        brand={<PlatformWordmark height={56} />}
        title={title}
        description={description}
        footer={
          <>
            <span>
              {PLATFORM_BRAND.name} · {PLATFORM_BRAND.product}
            </span>
            {dilDonusu && panelDiliAcik() && <KonsolDilSecimi don={dilDonusu} />}
          </>
        }
        panel={
          <div className={authStyles.panelIn}>
            <div className={authStyles.lrow}>
              <p className={authStyles.label}>{g('konsol')}</p>
              <p className={`${authStyles.stamp} ${authStyles.stampP}`}>{g('yalnizEkip')}</p>
            </div>
            <div className={authStyles.tiles}>
              {PARCELS(t).map((p, i) => (
                <div key={p.path} className={`${authStyles.parcel} ${authStyles[p.span]} ${p.hi ? authStyles.parcelHi : ''}`} style={{ '--i': i } as React.CSSProperties}>
                  <b>{p.label}</b>
                  <small>{p.path}</small>
                </div>
              ))}
            </div>
            <div className={authStyles.base}>
              <div className={authStyles.cart}>
                <Image src={emblem} alt="" width={32} height={34} sizes="32px" />
                <p>
                  {PLATFORM_BRAND.name} · {t('konsolAdi')}
                  <br />
                  {PLATFORM_BRAND.product}
                </p>
              </div>
              {/* KARO: geniş ekranda pafta köşesinde karşılar (dekoratif, alt=""); dar ekranda pafta gösterilmez, indirilmez */}
              <KaroMascot width={150} className={authStyles.karo} />
            </div>
          </div>
        }
      >
        <PanelSozluk moduller={GIRIS_MODULLERI}>{children}</PanelSozluk>
      </AuthFrame>
    </div>
  );
}
