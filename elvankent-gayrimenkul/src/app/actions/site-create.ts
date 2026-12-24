'use server';

import { revalidatePath, updateTag } from 'next/cache';
import type { T } from '@/i18n/cekirdek';
import { OFIS_ISLEM } from '@/i18n/tr/konsol/ofis-islem';
import { SITE_BILGISI } from '@/i18n/tr/konsol/site-bilgisi';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { domainConfig } from '@/modules/domains/config';
import { parseDomainInput } from '@/modules/domains/hostname';
import { addDomain } from '@/modules/domains/service';
import { orgSemasi, type CreateOrgInput } from '@/modules/platform/org-schema';
import { disabledFamilies, isMissingDesignAccessSchema } from '@/modules/platform/design-access';
import { provisionOrganization, type OwnerAccountState } from '@/modules/platform/provisioning';
import { sendInitialOwnerInvitation, type InitialInvitation } from '@/modules/platform/invitations/service';
import { ActionError, assertNoDbError, panelHatasi, runAction, type ActionResult } from '@/platform/actions';
import { panelCevirici, panelT } from '@/platform/auth/panel-dili';
import { requireSuperAdmin } from '@/platform/auth/session';
import type { BrandDraft } from '@/site-config/schema';
import { ManifestError, parseManifest } from '@/site-factory/manifest';
import { initialSiteSections, siteBilgiSemasi, type SiteInfo, type SiteInfoInput } from '@/site-factory/site-info';
import type { Json } from '@/types/supabase';

/**
 * YENİ SİTE OLUŞTUR (KARAY süper admin). Yeni müşteri VERİYLE açılır, kodla değil:
 *
 *   1. createSite     → organizasyon + sahip hesabı ve bekleyen davet (provisionOrganization) → site "taslak" durumuna
 *                       alınır (ziyaretçiye kapalı) → manifestin derlenmiş bölümleri (initialSiteSections:
 *                       önizlemeyle AYNI kaynak), marka/iletişim, site tipi özellikleri, özel alan adı
 *   2. (istemci)      → logo varsa mevcut marka yükleme API'siyle taslağa yüklenir
 *   3. publishNewSite → ilk sürüm yayınlanır; istenirse site hemen yayına alınır
 *
 * Migration gerektirmez: yalnızca mevcut, yetki denetimli veritabanı fonksiyonları kullanılır
 * (platform_create_organization, site_save_draft, site_set_features, site_publish, site_set_status,
 * domain_add (bekleyen özel alan adı) — hepsi yetki denetimli). Organizasyon kimliği istemciden alınmaz.
 */
const DESIGN_SECTIONS = ['theme', 'colors', 'typography', 'style', 'home', 'pages', 'seo'] as const;

export interface CreateSiteInput {
  account: CreateOrgInput;
  info: SiteInfoInput;
  manifest: unknown;
  /** Boş = yalnızca alt alan adı ({kısa-ad}.{platform alan adı}) */
  customDomain?: string;
}

function brandDraft(info: SiteInfo): BrandDraft {
  const draft: BrandDraft = {
    display_name: info.siteName,
    legal_name: info.companyName,
    tagline: info.tagline,
    phone: info.phone,
    whatsapp: info.whatsapp,
    email: info.email,
    address_line: info.address.line,
    address_district: info.address.district,
    address_city: info.address.city,
    instagram_url: info.social.instagram,
    facebook_url: info.social.facebook,
    x_url: info.social.x,
    youtube_url: info.social.youtube,
    linkedin_url: info.social.linkedin,
    tiktok_url: info.social.tiktok,
  };
  return Object.fromEntries(Object.entries(draft).filter(([, v]) => typeof v === 'string' && v)) as BrandDraft;
}

/** Alan adı servisinin hazır Türkçe iletisi (modules/domains/service.ts); başka dilde hata koduna göre karşılığı */
async function alanAdiHatasi(e: ActionError, t: T<typeof OFIS_ISLEM.tr>): Promise<string> {
  const anahtar = `alanAdi.${e.code}`;
  if (t.locale === 'tr' || e.ileti) return (await panelHatasi(e)).error;
  return Object.hasOwn(OFIS_ISLEM.tr, anahtar) ? t(anahtar as 'alanAdi.domain_taken') : t('alanAdiEklenemedi');
}

export async function createSite(raw: CreateSiteInput): Promise<ActionResult<{ id: string; slug: string; ownerEmail: string; ownerAccount: OwnerAccountState; warnings: string[]; invitation: InitialInvitation }>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    const cevir = await panelCevirici();
    const t = cevir(OFIS_ISLEM);
    // Her şey organizasyon açılmadan ÖNCE doğrulanır (yarım kayıt bırakmamak için)
    const info = siteBilgiSemasi(cevir(SITE_BILGISI)).safeParse(raw?.info);
    if (!info.success) throw new ActionError(info.error.issues[0]?.message ?? t('siteBilgileri'));
    try {
      parseManifest(raw?.manifest);
    } catch (e) {
      throw new ActionError(e instanceof ManifestError && t.locale === 'tr' ? e.message : t('manifestGecersiz'));
    }
    // KARAY'ın global olarak kapattığı aileyle yeni site açılamaz
    if ((await disabledFamilies(session.supabase)).disabled.has((raw.manifest as { designFamily: string }).designFamily)) throw new ActionError(t('aileKapali'));
    const account = orgSemasi(t).parse(raw?.account);
    let host: string | null = null;
    if (raw?.customDomain?.trim()) {
      const parsed = parseDomainInput(raw.customDomain, domainConfig().policy);
      if (!parsed.ok) {
        const ileti = t.locale === 'tr' ? parsed.message : t(`alanAdi.${parsed.error}`);
        throw new ActionError(ileti, 'validation', { customDomain: [ileti] });
      }
      host = parsed.hostname;
    }
    const { sections, features } = initialSiteSections(raw.manifest, info.data);

    const created = await provisionOrganization(session, account);
    const orgId = created.id;
    const db = session.supabase;
    const warnings: string[] = [];
    try {
      // Site provisionOrganization'da "taslak" açıldı: yapılandırma tamamlanana kadar ziyaretçiye kapalı
      for (const section of DESIGN_SECTIONS) {
        const { error } = await db.rpc('site_save_draft', { p_org: orgId, p_section: section, p_value: sections[section] as Json });
        assertNoDbError(error);
      }
      assertNoDbError((await db.rpc('site_save_draft', { p_org: orgId, p_section: 'brand', p_value: brandDraft(info.data) as Json })).error);
      assertNoDbError((await db.rpc('site_set_features', { p_org: orgId, p_overrides: features as Json })).error);
    } catch {
      throw new ActionError(t('yapilandirmaYarim', { ad: account.slug }));
    }
    // Seçilen aile ofise izinli olarak kaydedilir (ofis panelinde tasarımını görebilsin);
    // yetki tabloları yoksa (migration uygulanmamış) yalnızca uyarı
    const family = (raw.manifest as { designFamily: string }).designFamily;
    const grant = await db.rpc('platform_set_org_design_families', { p_org: orgId, p_families: [family] });
    if (grant.error && !isMissingDesignAccessSchema(grant.error)) warnings.push(t('aileIzni'));
    // Özel alan adı DOĞRULANMADAN bağlanmaz (P0.5): bekleyen kayıt açılır; TXT doğrulaması ve
    // yönlendirme sitenin Alan adı sekmesinden yapılır. Site o zamana kadar varsayılan adreste açılır.
    if (host) {
      try {
        await addDomain({ userId: session.user.id, platform: true }, orgId, host);
        warnings.push(t('alanAdiEklendi', { ad: host }));
      } catch (e) {
        warnings.push(e instanceof ActionError ? `${host}: ${await alanAdiHatasi(e, t)}` : t('alanAdiEklenemedi'));
      }
    }
    updateTag(cacheTags.tenants);
    revalidatePath('/platform', 'layout');
    // PILOT: sahip daveti açılışla birlikte kendiliğinden gider; gönderilemezse site kalır, sonuç ekranından yeniden denenir
    const invitation = await sendInitialOwnerInvitation(session, orgId, created.ownerAccount);
    if (invitation.status === 'sent' && invitation.warning) warnings.push(invitation.warning);
    return { id: orgId, slug: account.slug, ownerEmail: created.ownerEmail, ownerAccount: created.ownerAccount, warnings, invitation };
  });
}

/** İlk sürümü yayınlar (logo yüklemesinden sonra); activate: site hemen ziyaretçiye açılır */
export async function publishNewSite(orgId: string, activate: boolean): Promise<ActionResult<{ version: number }>> {
  const t = await panelT(OFIS_ISLEM);
  return runAction(async () => {
    if (!isUuid(orgId)) throw new ActionError(t('siteGecersiz'));
    const session = await requireSuperAdmin();
    // i18n-disi: sürüm notu veritabanına yazılır, ekranların dili kayda karışmaz
    const { data, error } = await session.supabase.rpc('site_publish', { p_org: orgId, p_note: 'İlk yayın (Yeni Site Oluştur)' });
    assertNoDbError(error);
    if (activate === true) assertNoDbError((await session.supabase.rpc('site_set_status', { p_org: orgId, p_status: 'active', p_message: undefined })).error);
    updateTag(cacheTags.tenants);
    updateTag(cacheTags.org(orgId));
    revalidatePath('/platform', 'layout');
    return { version: data as number };
  }, t('siteOlusturuldu'));
}
