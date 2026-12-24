import { getT } from '#i18n';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { GIRIS_MODULLERI } from '@/i18n/panel-moduller';
import Link from '@/components/common/intent-link';
import { AuthFrame, authStyles } from '@/components/panel/auth-frame';
import { PanelDilSecimi } from '@/components/panel/dil-secimi';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { Logo } from '@/components/brand/logo';
import { RealOfficeScope } from '@/components/common/real-office-scope';
import { brandingUrl } from '@/modules/media/variants';
import { panelDiliAcik } from '@/platform/auth/panel-dili';
import { authThemeCss } from '@/platform/branding/panel-theme';
import { getTenantFromRequest } from '@/platform/tenant/tenant';

/** Ofis adının baş harfleri (Monogram ile aynı kural) — pafta monogramı için */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toLocaleUpperCase('tr-TR');
}

/** Sabit seçici: yalnız bu çerçeve (data-auth-surface="office"); içerik kullanıcı girdisi değildir */
const OFFICE_SCOPE = '[data-auth-surface="office"]';

/**
 * Ofis paneli giriş / şifre / doğrulama sayfalarının çerçevesi (UI-09): bulunulan alan adındaki ofisin markası ve rengi
 * (beyaz etiket; ofis rengi baskın). Renkler sunucuda ofisin doğrulanmış renklerinden üretilir (authThemeCss).
 * KARAY (platform) girişi için PlatformAuthCard kullanılır — bu dosya KARAY yazı tipini, logosunu ve mavisini içe aktarmaz.
 * Ofis adı/logosu yoksa "Yönetim Paneli" ve baş harfleri gösterilir.
 */
export async function AuthCard({
  title,
  description,
  dilDonusu,
  children,
}: {
  title: string;
  description?: string;
  /** Dil seçiminden sonra dönülecek panel adresi; verilmezse ya da panel dili kapalıysa seçici çizilmez */
  dilDonusu?: string;
  children: React.ReactNode;
}) {
  const t = getT(GIRIS_SAYFASI);
  const tenant = await getTenantFromRequest().catch(() => null);
  const name = tenant?.settings.display_name ?? t('panelAdi');
  const css = authThemeCss(tenant?.settings.primary_color, tenant?.settings.accent_color, OFFICE_SCOPE);
  return (
    <>
      <style href={`auth-${tenant?.id ?? 'default'}`} precedence="high">
        {css}
      </style>
      <RealOfficeScope orgId={tenant?.id} />
      <AuthFrame
        family="office"
        brand={<Logo name={name} logoUrl={brandingUrl(tenant?.settings.logo_url)} href="/" />}
        title={title}
        description={description}
        footer={
          <>
            <Link href="/">{t('siteyeDon')}</Link>
            {dilDonusu && panelDiliAcik() && <PanelDilSecimi don={dilDonusu} />}
            <span>{t('altyapi')}</span>
          </>
        }
        panel={
          <div className={`${authStyles.panelIn} ${authStyles.center}`}>
            <div className={authStyles.own}>
              <div className={authStyles.bigmono}>
                <span>{initials(name)}</span>
              </div>
              <p className={authStyles.stamp}>{t('sizinOfisiniz')}</p>
              <p className={authStyles.bigname}>{name}</p>
              <p className={authStyles.label}>{t('yonetimPaneli')}</p>
            </div>
          </div>
        }
      >
        <PanelSozluk moduller={GIRIS_MODULLERI}>{children}</PanelSozluk>
      </AuthFrame>
    </>
  );
}
