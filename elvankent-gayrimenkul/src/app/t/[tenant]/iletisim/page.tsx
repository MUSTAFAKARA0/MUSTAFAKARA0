import type { Metadata } from 'next';
import { getT } from '#i18n';
import { ArrowUpRight, Clock, Mail, MapPin, Phone } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { PageHeader } from '@/components/common/page-header';
import { OfisMetni } from '@/components/content/ofis-metni';
import { ContactForms } from '@/components/forms/contact-forms';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import { createServiceClient } from '@/lib/supabase/server';
import { LazyMap } from '@/components/common/maps/lazy-map';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { formatlar } from '@/lib/format';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { ILETISIM_SAYFASI } from '@/i18n/tr/site/iletisim-sayfasi';
import { MENU } from '@/i18n/tr/site/menu';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { formatOpeningHours, parseOpeningHours } from '@/modules/content/hours';
import { publicMapConfig } from '@/modules/maps/providers';
import { pageCanonical, pageShare } from '@/modules/seo/og';
import { getSiteView, requireSiteTenant } from '@/site-config/load';
import { applyPageSeo, guardSitePage, sitePageSettings } from '@/site-config/pages';

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/iletisim'>): Promise<Metadata> {
  const tenant = await requireSiteTenant((await params).tenant, '/iletisim');
  const title = getT(MENU)('iletisim');
  const description = getT(ILETISIM_SAYFASI)('metaAciklama', { ofis: tenant.settings.display_name });
  // Ofisin arama motoru metni Türkçedir; İngilizce sayfada varsayılan İngilizce kalır
  return applyPageSeo(tenant.locale === 'en' ? undefined : await sitePageSettings(tenant, 'iletisim'), {
    title,
    description,
    ...pageCanonical(tenant, '/iletisim'),
    ...pageShare(tenant, { title, description, path: '/iletisim' }, (await getSiteView(tenant)).preview),
  });
}

export default async function ContactPage({ params }: PageProps<'/t/[tenant]/iletisim'>) {
  const tenant = await requireSiteTenant((await params).tenant, '/iletisim');
  await guardSitePage(tenant, 'iletisim');
  const t = getT(ILETISIM_SAYFASI);
  const baslik = getT(MENU)('iletisim');
  const tKatalog = getT(KATALOG);
  const { formatPhoneDisplay } = formatlar(getT(BICIM));
  const s = tenant.settings;
  const phone = telHref(s.phone);
  const wa = tenant.site.overrides.whatsapp === false ? null : whatsappHref(s.whatsapp ?? s.phone, getT(CERCEVE)('whatsappMesaj'));
  const address = [s.address_line, s.address_district, s.address_city].filter(Boolean).join(', ');
  const hours = formatOpeningHours(parseOpeningHours(s.opening_hours));
  const hasOffice = s.office_latitude !== null && s.office_longitude !== null;
  const map = publicMapConfig();
  // P2-D · arama talebi: yalnız kriter tabloları uygulanmışsa (canlı migration öncesi seçenek görünmez) ve ofis talep kabul
  // ediyorsa. Taksonomi yüklenemezse yalnız mesaj formu; mahalleler seçilen ilçe için ayrıca yüklenir.
  const searchAvailable = tenant.siteState === 'open' && (await searchCriteriaApplied());
  const searchTaxonomy = !searchAvailable
    ? null
    : await getTaxonomy()
    .then((x) => ({
      cities: x.cities.map((c) => ({ id: c.id, name: c.name })),
      districts: x.districts.map((d) => ({ id: d.id, city_id: d.city_id, name: d.name })),
      propertyTypes: x.propertyTypes.map((p) => ({ id: p.id, category: p.category, name: propertyTypeName(p, tKatalog) })),
      features: x.features.map((f) => ({ id: f.id, label: featureName(f, tKatalog), feature_group: f.feature_group })),
    }))
    .catch(() => null);
  const directions = hasOffice
    ? `https://www.google.com/maps/dir/?api=1&destination=${s.office_latitude},${s.office_longitude}`
    : address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
      : null;

  const items = [
    s.phone && phone ? { icon: Phone, label: t('telefon'), value: formatPhoneDisplay(s.phone), href: phone } : null,
    wa ? { icon: WhatsAppIcon, label: 'WhatsApp', value: t('mesajGonderin'), href: wa, external: true } : null,
    s.email ? { icon: Mail, label: t('eposta'), value: s.email, href: `mailto:${s.email}` } : null,
    address ? { icon: MapPin, label: t('adres'), value: address, href: directions, external: true } : null,
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href: string | null; external?: boolean }[];

  return (
    <>
      <PageHeader
        tenant={tenant}
        title={baslik}
        description={t('aciklama')}
        crumbs={[{ name: baslik, path: '/iletisim' }]}
      />
      <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-14">
        {/* 2027: form önce (asıl eylem; DOM sırası = görsel sıra), ofis kartı geniş ekranda sağda, telefonda altta */}
        <div className="rounded-[1.5rem] border border-border bg-surface p-6 shadow-[0_18px_40px_-30px_rgb(8_10_12/0.35)] sm:p-10">
          <h2 className="font-display text-[1.75rem] leading-tight">{t('bizeYazin')}</h2>
          <p className="mt-2 text-[15px] text-muted-foreground">{t('bizeYazinAciklama')}</p>
          <ContactForms taxonomy={searchTaxonomy} />
        </div>
        <div className="space-y-8 lg:sticky lg:top-28 lg:self-start">
          {/* Ofis bilgi kartı: yalnız ofisin girdiği veriler (olmayan satır gösterilmez); veri yoksa bile ofis adı, slogan ve hizmet bölgesi ile boş sütun kalmaz */}
          <section aria-label={t('bilgiler')} className="overflow-hidden rounded-[1.5rem] border border-border bg-surface shadow-sm">
            <div className="bg-primary px-6 py-6 text-primary-fg sm:px-7">
              <h2 className="font-display text-[1.75rem] leading-tight text-primary-fg">{s.display_name}</h2>
              {s.tagline && <p className="mt-1.5 text-[15px] text-primary-fg"><OfisMetni>{s.tagline}</OfisMetni></p>}
            </div>
            <ul className="divide-y divide-border">
              {items.map(({ icon: Icon, label, value, href, external }) => {
                const inner = (
                  <>
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-muted-foreground">{label}</span>
                      <span className="numeric mt-0.5 block font-semibold break-words text-foreground">{value}</span>
                    </span>
                    {external && <ArrowUpRight className="size-4 shrink-0 self-center text-muted-foreground" aria-hidden />}
                  </>
                );
                return (
                  <li key={label}>
                    {href ? (
                      <a
                        href={href}
                        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        className="flex items-start gap-4 px-6 py-4 transition hover:bg-surface-muted sm:px-7"
                      >
                        {inner}
                      </a>
                    ) : (
                      <div className="flex items-start gap-4 px-6 py-4 sm:px-7">{inner}</div>
                    )}
                  </li>
                );
              })}
              {s.service_area && (
                <li className="flex items-start gap-4 px-6 py-4 sm:px-7">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink">
                    <MapPin className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-muted-foreground">{t('hizmetBolgesi')}</span>
                    <span className="mt-0.5 block font-semibold text-foreground"><OfisMetni>{s.service_area}</OfisMetni></span>
                  </span>
                </li>
              )}
              {(hours.length > 0 || s.working_hours_note) && (
                <li className="flex items-start gap-4 px-6 py-4 sm:px-7">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink">
                    <Clock className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-muted-foreground">{t('calismaSaatleri')}</span>
                    <span className="mt-0.5 block space-y-0.5 font-medium wrap-anywhere">
                      {hours.map((h) => (
                        <span key={h} className="numeric block">
                          {h}
                        </span>
                      ))}
                      {s.working_hours_note && <span className="block text-muted-foreground"><OfisMetni>{s.working_hours_note}</OfisMetni></span>}
                    </span>
                  </span>
                </li>
              )}
            </ul>
          </section>
          {hasOffice && (
            <LazyMap
              center={{ lat: Number(s.office_latitude), lng: Number(s.office_longitude) }}
              mode="pin"
              zoom={16}
              attribution={map.attribution}
              maxZoom={map.maxZoom}
              ariaLabel={t('ofisKonumu', { ofis: s.display_name })}
              className="h-[320px] overflow-hidden rounded-2xl border border-border"
            />
          )}
        </div>
      </div>
    </>
  );
}

/** Kriter tablosu var mı (P2-D migration'ı uygulanmış mı). Hata ya da yapılandırma eksikse seçenek gizlenir. */
async function searchCriteriaApplied(): Promise<boolean> {
  const supabase = createServiceClient();
  if (!supabase) return false;
  const { error } = await supabase.from('search_criteria').select('id').limit(1);
  return !error;
}
