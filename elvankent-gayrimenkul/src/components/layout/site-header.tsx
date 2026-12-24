import { getT } from '#i18n';
import { OfisMetni } from '@/components/content/ofis-metni';
import { Logo } from '@/components/brand/logo';
import { DilSecici } from '@/components/layout/dil-secici';
import { HeaderActions, DesktopNav, MobileMenu } from '@/components/layout/header-client';
import { isHrefAvailable, resolveNav } from '@/site-config/nav';
import { getFormat } from '@/hooks/use-format';
import type { Locale } from '@/i18n/cekirdek';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { MENU } from '@/i18n/tr/site/menu';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { cn } from '@/lib/utils';
import { brandingUrl } from '@/modules/media/variants';
import type { SiteView } from '@/site-config/load';
import type { Tenant } from '@/platform/tenant/tenant';

/**
 * Site başlığı: menü, telefon/WhatsApp, çağrı düğmesi ve görünüm KARAY Web Sitesi
 * Yönetimi'nden (Header + Menü) gelir; ayar yoksa varsayılan başlık. Düzen sitenin tasarım
 * manifestinden gelir: classic (varsayılan) · centered (ortalı logo, ayrı menü satırı) ·
 * floating (ayrık, yarı saydam; yalnızca CSS — Theme Engine › design-css.ts).
 */
export function SiteHeader({ tenant, hasBlog, view }: { tenant: Tenant; hasBlog: boolean; view: SiteView }) {
  const t = getT(CERCEVE);
  const { formatPhoneDisplay } = getFormat();
  const s = tenant.settings;
  const h = view.config.header;
  const nav = resolveNav(view, hasBlog, getT(MENU));
  const phone = telHref(s.phone);
  const whatsapp = view.features.whatsapp ? whatsappHref(s.whatsapp ?? s.phone, t('whatsappMesaj')) : null;
  // Header zemini: Header ayarı boşsa temanın varsayılanı
  const headerStyle = view.style.header;
  const dark = headerStyle === 'dark';
  const cta = h.cta && isHrefAvailable(h.cta.href, view, hasBlog) ? h.cta : null;
  // İkiden az dil varsa seçici hiç çizilmez (varsayılan)
  const diller: Locale[] = ['tr', ...h.languages];
  const cokDilli = diller.length > 1;
  // Menü logoyla aynı satırdaysa seçiciye 1280 px altında yer yok: menü düğmesine (seçici menünün başında) geçilir
  const genis = cokDilli && view.style.headerLayout !== 'centered';
  const mobileLogo = brandingUrl(s.logo_mobile_url);
  const logo = (className: string) => (
    <Logo
      name={s.display_name}
      logoUrl={brandingUrl(s.logo_url)}
      mobileLogoUrl={mobileLogo}
      tone={dark ? 'light' : 'dark'}
      display={h.brand}
      tagline={h.showTagline ? s.tagline : null}
      className={className}
    />
  );
  const actions = (
    <div className={cn('flex shrink-0 items-center justify-self-end gap-1 sm:gap-2', genis && 'lg:col-start-3')}>
      {cokDilli && <DilSecici diller={diller} yer="cubuk" className={genis ? 'hidden xl:block' : 'hidden lg:block'} />}
      <HeaderActions
        phoneHref={h.showPhone ? phone : null}
        phoneLabel={h.showPhone && s.phone ? formatPhoneDisplay(s.phone) : null}
        whatsappHref={h.showWhatsapp ? whatsapp : null}
        mobilePhoneHref={h.mobile.showPhone ? phone : null}
        showFavorites={h.showFavorites && view.features.favorites}
        cta={cta}
      />
      <MobileMenu
        items={nav}
        name={s.display_name}
        phoneHref={phone}
        phoneLabel={s.phone ? formatPhoneDisplay(s.phone) : null}
        whatsappHref={h.mobile.showWhatsapp ? whatsapp : null}
        showFavorites={view.features.favorites}
        address={[s.address_line, s.address_district, s.address_city].filter(Boolean).join(', ') || null}
        dilSecici={cokDilli ? <DilSecici diller={diller} yer="menu" className="mb-5" /> : null}
        genis={genis}
      />
    </div>
  );
  const headerClass = cn(
    'site-header top-0 z-40 border-b border-border/80 bg-surface/95 text-foreground backdrop-blur supports-[backdrop-filter]:bg-surface/85',
    h.sticky ? 'sticky' : 'relative',
  );

  // Ortalı logo (editoryal): üst satırda konum · logo · aksiyonlar, altta ayrı menü satırı.
  // Telefonda klasik düzenle aynıdır (marka + aksiyonlar + menü düğmesi).
  if (view.style.headerLayout === 'centered') {
    const area = [s.address_district, s.address_city].filter(Boolean).join(', ') || s.service_area;
    return (
      <header data-header-style={headerStyle} className={headerClass}>
        <div className="site-header-bar container-page">
          <div className={cn('flex items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-6', h.height === 'compact' ? 'h-14 lg:h-16' : 'h-16 lg:h-[76px]')}>
            <p className="hidden truncate text-[12px] font-semibold tracking-[0.16em] text-muted-foreground uppercase lg:block"><OfisMetni>{area}</OfisMetni></p>
            {logo('max-w-full justify-self-start lg:justify-self-center')}
            {actions}
          </div>
          <div className="hidden h-14 items-center justify-center border-t border-border/70 lg:flex">
            <DesktopNav items={nav} placement="row" />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header data-header-style={headerStyle} className={headerClass}>
      {/* Üç bölge: marka (sol) · menü (tam ortada) · aksiyonlar (sağ). Telefonda marka + aksiyonlar + menü düğmesi. */}
      <div
        className={cn(
          genis
            ? // Seçici varken eylemler kendi genişliğinden dara inmez: menü ortadan biraz kayar, üstüne binilmez
              'site-header-bar container-page flex items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] lg:gap-6'
            : 'site-header-bar container-page flex items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-6',
          h.height === 'compact' ? 'h-14 lg:h-16' : 'h-16 lg:h-[78px]',
        )}
      >
        {logo('max-w-full justify-self-start')}
        <DesktopNav items={nav} genis={genis} />
        {actions}
      </div>
    </header>
  );
}
