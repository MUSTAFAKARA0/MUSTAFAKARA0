import Link from '@/components/common/intent-link';
import { AuthFrame, authStyles } from '@/components/panel/auth-frame';
import { Logo } from '@/components/brand/logo';
import { RealOfficeScope } from '@/components/common/real-office-scope';
import { brandingUrl } from '@/modules/media/variants';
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
export async function AuthCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  const tenant = await getTenantFromRequest().catch(() => null);
  const name = tenant?.settings.display_name ?? 'Yönetim Paneli';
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
            <Link href="/">← Siteye dön</Link>
            <span>KARAYS altyapısıyla çalışır</span>
          </>
        }
        panel={
          <div className={`${authStyles.panelIn} ${authStyles.center}`}>
            <div className={authStyles.own}>
              <div className={authStyles.bigmono}>
                <span>{initials(name)}</span>
              </div>
              <p className={authStyles.stamp}>Sizin ofisiniz</p>
              <p className={authStyles.bigname}>{name}</p>
              <p className={authStyles.label}>Yönetim paneli</p>
            </div>
          </div>
        }
      >
        {children}
      </AuthFrame>
    </>
  );
}
