import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ABONELIK_SERIDI } from '@/i18n/tr/panel/abonelik';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { PANEL_MENU } from '@/i18n/tr/panel/menu';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { AdminShell } from '@/components/admin/admin-shell';
import { OrgPanelScope } from '@/components/admin/org-panel-scope';
import { SubscriptionStrip } from '@/components/admin/subscription-strip';
import { RealOfficeScope } from '@/components/common/real-office-scope';
import { NotificationBell } from '@/components/admin/notification-bell';
import { subscriptionStrip } from '@/modules/billing/subscription-strip';
import { entitlementNotice } from '@/modules/billing/entitlement-notice';
import { filterNav } from '@/components/admin/nav-config';
import { brandingUrl } from '@/modules/media/variants';
import { siteIconSvg } from '@/modules/seo/site-icon';
import { ORG_PANEL_SCOPE_SCRIPT } from '@/lib/org-panel-scope';
import { panelCevirici, panelDiliAcik } from '@/platform/auth/panel-dili';
import { panelThemeCss } from '@/platform/branding/panel-theme';
import { buildTheme, themeCss } from '@/platform/branding/theme';
import { getOrgBrand, requirePageContext } from '@/platform/auth/session';
import { getTenantFromRequest } from '@/platform/tenant/tenant';
import { getOrgSetup } from '@/site-editor/setup';
import { shouldRedirectToSetup } from '@/modules/onboarding/setup-state';

/** Panel simgesi = aktif ofisin simgesi (yüklenmişse), yoksa ofis adından üretilen otomatik simge */
export async function generateMetadata(): Promise<Metadata> {
  const brand = await getOrgBrand();
  if (!brand) return {};
  const icon =
    brandingUrl(brand.faviconUrl) ??
    `data:image/svg+xml,${encodeURIComponent(siteIconSvg({ display_name: brand.displayName ?? '', primary_color: brand.primaryColor ?? '', accent_color: brand.accentColor ?? '' }))}`;
  return { icons: { icon } };
}

export default async function PanelLayout({ children }: LayoutProps<'/admin'>) {
  // Düzen her panel sayfasını (Hesabım dahil) sarar: şifre değişikliği kapısı sayfaların kendisindedir (requirePageContext)
  const ctx = await requirePageContext(undefined, { allowPasswordChangePending: true });
  const cevir = await panelCevirici();
  const [t, tRol, tSerit] = [cevir(KABUK), cevir(ROLLER), cevir(ABONELIK_SERIDI)];
  // Marka (tema/logo) oturum bağlamıyla aynı çağrıda gelir (ek sorgu yok); rozet sayımı paralel
  const [tenant, newLeads, brand, subscription, setup, entitlement] = await Promise.all([
    getTenantFromRequest().catch(() => null),
    // Menüde "yeni talep" rozeti: ofisin henüz ilgilenmediği talepler
    ctx.can('leads.read')
      ? ctx.supabase
          .from('leads')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', ctx.org.id)
          .eq('status', 'new')
          .is('deleted_at', null)
          .then((r) => r.count ?? 0)
      : Promise.resolve(0),
    getOrgBrand(),
    // KI-21: abonelik durum şeridi için son abonelik satırı (iptal/süresi dolmuş dahil; RLS: üyeler okur). Yalnız gösterim.
    ctx.supabase
      .from('subscriptions')
      .select('status, trial_ends_at, renewal_at, cancelled_at, started_at, updated_at')
      .eq('organization_id', ctx.org.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r) => r.data ?? null),
    // PILOT · ilk kurulum: kurulumu açık YENİ ofiste ayar yetkili kullanıcı odaklı akışa yönlenir. Tablo yoksa
    // (bekleyen migration I uygulanmamış) ya da eski ofiste satır 'legacy' → yönlendirme yok.
    ctx.can('settings.manage') ? getOrgSetup(ctx.supabase, ctx.org.id).then((r) => r.setup) : Promise.resolve(null),
    // P1-C: sunucuda uygulanan abonelik aşaması (fonksiyon yoksa ya da bayrak kapalıysa bildirim yok)
    ctx.supabase.rpc('org_entitlement', { p_org: ctx.org.id }).then((r) => (r.error ? null : (r.data?.[0] ?? null))),
  ]);
  // Şifre değişikliği bekleyen kullanıcı önce şifresini belirler (kurulum sayfası da şifre kapısından geçer; döngü olmasın)
  if (!ctx.profile.passwordChangeRequired && shouldRedirectToSetup(setup, ctx.can('settings.manage'))) redirect('/admin/kurulum');
  // "Verilerinizi indirin" Ayarlar › Veri dışa aktarma'ya gider: o sayfa settings.manage, dışa aktarma data.export ister
  const canExport = ctx.can('data.export') && ctx.can('settings.manage');
  const strip = entitlementNotice(entitlement, { canExport }, tSerit) ?? subscriptionStrip(subscription, { canExport }, tSerit);
  const nav = filterNav(ctx.can, ctx.hasFeature, cevir(PANEL_MENU));
  // Aktif organizasyonun sitesi: bulunulan alan adı aynı ofisse göreli kök, değilse yok
  const siteUrl = tenant?.id === ctx.org.id ? '/' : null;
  // Seçiciye yalnız doğrulanmış UUID girer (savunma derinliği; değer oturum bağlamındaki DB kimliği)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ctx.org.id)) throw new Error('Geçersiz organizasyon kimliği');
  const scope = `[data-org-theme="${ctx.org.id}"],body:has([data-org-theme="${ctx.org.id}"])`;
  return (
    <div data-org-theme={ctx.org.id} className="contents">
      {/* panel.css kapsam işareti: ilk boyamadan önce betik, sayfa yenilenmeden geçişte bileşen */}
      <script dangerouslySetInnerHTML={{ __html: ORG_PANEL_SCOPE_SCRIPT }} />
      <OrgPanelScope />
      <RealOfficeScope orgId={ctx.org.id} />
      <style href={`org-theme-${ctx.org.id}`} precedence="high">
        {themeCss(buildTheme(brand?.primaryColor, brand?.accentColor), scope)}
      </style>
      {/* Panel tokenları (--pn-*): ofis renginden türetilir; açık ve koyu blok, panel.css bunları mevcut tokenlara bağlar */}
      <style href={`org-panel-${ctx.org.id}`} precedence="high">
        {panelThemeCss(brand?.primaryColor, brand?.accentColor, scope)}
      </style>
      <AdminShell
        nav={nav}
        org={{
          id: ctx.org.id,
          name: ctx.org.name,
          logoUrl: brandingUrl(brand?.logoUrl),
        }}
        orgs={ctx.memberships.map((m) => ({
          id: m.orgId,
          name: m.name,
          roleLabel: tRol(`rol.${m.role}`),
        }))}
        user={{
          name: ctx.profile.fullName || ctx.user.email || t('kullanici'),
          email: ctx.user.email ?? '',
          roleLabel: tRol(`rol.${ctx.role}`),
        }}
        siteUrl={siteUrl}
        canCreateListing={ctx.can('properties.create')}
        passwordChangeRequired={ctx.profile.passwordChangeRequired}
        dilSecimi={panelDiliAcik()}
        badges={{ '/admin/talepler': newLeads }}
        // Şifre değişikliği beklerken bildirim ucu kapalı (getOrgContext → 401): zil hiç yüklenmez, boş yoklama olmaz
        headerExtra={ctx.profile.passwordChangeRequired ? null : <NotificationBell />}
      >
        <SubscriptionStrip strip={strip} />
        {children}
      </AdminShell>
    </div>
  );
}
