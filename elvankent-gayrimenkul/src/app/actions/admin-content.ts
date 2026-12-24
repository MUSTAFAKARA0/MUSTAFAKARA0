'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { ICERIK_ISLEM } from '@/i18n/tr/panel/icerik-islem';
import { cacheTags } from '@/lib/cache-tags';
import { formatNumber } from '@/lib/format';
import { slugify } from '@/lib/slug';
import { isUuid } from '@/lib/utils';
import { zodHatasi } from '@/lib/zod-tr';
import { PAGE_DEFINITIONS, type PageKey } from '@/modules/content/default-pages';
import { ActionError, assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { panelCevirici, panelT } from '@/platform/auth/panel-dili';
import { requirePermission, type OrgContext } from '@/platform/auth/session';
import { saveSeoDraft } from '@/site-editor/service';
import type { SavedDraft } from '@/site-editor/types';

/**
 * İçerik yönetimi: blog yazıları, düzenlenebilir sayfalar, bölge sayfaları,
 * yönlendirmeler ve site geneli SEO ayarları.
 *
 * Yetki iki katmanlıdır: burada `content.manage` / `seo.manage` erken
 * doğrulanır, asıl karar veritabanında RLS ile verilir. Organizasyon kimliği
 * istemciden ALINMAZ; kullanıcının doğrulanmış aktif üyeliğinden gelir.
 */

// -----------------------------------------------------------------------------
// Ortak alanlar
// -----------------------------------------------------------------------------

/* İleti üreten şemalar ve yükleyiciler `t` alır: ileti, işlemi yapan kişinin panel dilindedir */
type IslemT = T<typeof ICERIK_ISLEM.tr>;

/** Tek satırlık düz metin: HTML işaretleri ve fazla boşluklar atılır */
const clean = (v: string) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();

const requiredText = (t: IslemT, min: number, max: number, label: string) =>
  z
    .string({ error: t('gerekli', { alan: label }) })
    .max(max * 2, { error: t('enFazlaAlan', { alan: label, n: max }) })
    .transform(clean)
    .pipe(
      z
        .string()
        .min(min, { error: t('enAzAlan', { alan: label, n: min }) })
        .max(max, { error: t('enFazlaAlan', { alan: label, n: max }) }),
    );

const optionalText = (t: IslemT, max: number) =>
  z
    .string()
    .max(max * 2, { error: t('enFazla', { n: max }) })
    .transform(clean)
    .pipe(z.string().max(max, { error: t('enFazla', { n: max }) }))
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/**
 * Markdown gövdesi. HTML'e izin verilmez; metin güvenli işleyiciyle (React
 * kaçışlamalı) gösterildiği için burada yalnızca satır sonları normalleşir.
 */
const markdown = (t: IslemT, max: number) =>
  z
    .string()
    .max(max, { error: t('icerikUzun', { n: formatNumber(max, t.locale) }) })
    .transform((v) => v.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim());

const contentStatus = (t: IslemT) => z.enum(['draft', 'published'], { error: t('durumGecersiz') });

function invalidateContent(orgId: string) {
  updateTag(cacheTags.content(orgId));
}

function invalidateRedirects(orgId: string) {
  updateTag(cacheTags.redirects(orgId));
}

/**
 * Adresi değişen (yayında olmuş) içerik için kalıcı yönlendirme. Zincirler
 * düzleştirilir; yeni adrese işaret eden eski bir yönlendirme varsa kaldırılır.
 * Yönlendirme tablosu `seo.manage` yetkisi ister (RLS); yetki yoksa atlanır.
 */
async function moveAddress(ctx: OrgContext, fromPath: string, toPath: string) {
  if (fromPath === toPath || !ctx.can('seo.manage')) return;
  const db = ctx.supabase;
  await db.from('redirects').delete().eq('organization_id', ctx.org.id).eq('from_path', toPath);
  await db.from('redirects').update({ to_path: toPath }).eq('organization_id', ctx.org.id).eq('to_path', fromPath);
  const { error } = await db
    .from('redirects')
    .upsert({ organization_id: ctx.org.id, from_path: fromPath, to_path: toPath, status_code: 308 }, { onConflict: 'organization_id,from_path' });
  if (error) console.warn('[content] redirect upsert failed', error.code);
  invalidateRedirects(ctx.org.id);
}

// -----------------------------------------------------------------------------
// Blog yazıları
// -----------------------------------------------------------------------------
const makePostSchema = (t: IslemT) => z
  .object({
    title: requiredText(t, 3, 140, t('alan.baslik')),
    slug: z
      .string()
      .max(160, { error: t('adresUzun') })
      .optional()
      .transform((v) => (v && v.trim() ? slugify(v, 120) : '')),
    excerpt: optionalText(t, 300),
    body: markdown(t, 50000),
    cover_media_id: z.uuid({ error: t('kapakGecersiz') }).nullable().optional(),
    status: contentStatus(t),
    published_at: z.iso.datetime({ offset: true, error: t('tarihGecersiz') }).nullable().optional(),
    seo_title: optionalText(t, 70),
    seo_description: optionalText(t, 200),
    expected_updated_at: z.string().max(64).nullable().optional(),
  })
  .superRefine((v, issue) => {
    if (v.status === 'published' && v.body.length < 200) {
      issue.addIssue({ code: 'custom', path: ['body'], message: t('yayinIcinIcerik', { n: v.body.length }) });
    }
  });

export type PostInput = z.input<ReturnType<typeof makePostSchema>>;

async function loadPost(ctx: OrgContext, id: string, t: IslemT) {
  if (!isUuid(id)) throw new NotFoundError(t('yazi.bulunamadi'));
  const { data, error } = await ctx.supabase
    .from('posts')
    .select('id, organization_id, slug, status, published_at, updated_at, deleted_at')
    .eq('id', id)
    .maybeSingle();
  assertNoDbError(error);
  if (!data || data.organization_id !== ctx.org.id) throw new NotFoundError(t('yazi.yetkiYok'));
  return data;
}

async function assertCover(ctx: OrgContext, mediaId: string | null | undefined, t: IslemT) {
  if (!mediaId) return;
  const { data } = await ctx.supabase.from('media_assets').select('organization_id, status').eq('id', mediaId).maybeSingle();
  if (!data || data.organization_id !== ctx.org.id) throw new ActionError(t('kapakBaskaOfis'));
  if (data.status !== 'ready') throw new ActionError(t('kapakHazirDegil'));
}

export async function savePost(
  id: string | null,
  raw: PostInput,
): Promise<ActionResult<{ id: string; slug: string; status: 'draft' | 'published'; updatedAt: string; publishedAt: string | null }>> {
  const cevir = await panelCevirici();
  const t = cevir(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('content.manage');
    const input = makePostSchema(t).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    await assertCover(ctx, input.cover_media_id, t);

    const fields = {
      title: input.title,
      slug: input.slug,
      excerpt: input.excerpt ?? null,
      body: input.body,
      cover_media_id: input.cover_media_id ?? null,
      status: input.status,
      seo_title: input.seo_title ?? null,
      seo_description: input.seo_description ?? null,
      ...(input.published_at !== undefined ? { published_at: input.published_at } : {}),
    };
    const returning = 'id, slug, status, updated_at, published_at';

    if (!id) {
      const { data, error } = await ctx.supabase
        .from('posts')
        .insert({ ...fields, organization_id: ctx.org.id, author_id: ctx.user.id })
        .select(returning)
        .single();
      assertNoDbError(error);
      invalidateContent(ctx.org.id);
      return { id: data!.id, slug: data!.slug, status: data!.status, updatedAt: data!.updated_at, publishedAt: data!.published_at };
    }

    const existing = await loadPost(ctx, id, t);
    if (existing.deleted_at) throw new ActionError(t('yazi.copte'));
    if (input.expected_updated_at && input.expected_updated_at !== existing.updated_at) {
      throw new ActionError(t('yazi.cakisma'), 'conflict');
    }
    const { data, error } = await ctx.supabase.from('posts').update(fields).eq('id', id).select(returning).single();
    assertNoDbError(error);
    if (existing.published_at && data!.slug !== existing.slug) {
      await moveAddress(ctx, `/blog/${existing.slug}`, `/blog/${data!.slug}`);
    }
    invalidateContent(ctx.org.id);
    return { id: data!.id, slug: data!.slug, status: data!.status, updatedAt: data!.updated_at, publishedAt: data!.published_at };
  });
}

/** Çöp kutusuna taşır (yayından kalkar) veya geri yükler (taslak olarak) */
export async function setPostDeleted(id: string, deleted: boolean): Promise<ActionResult<null>> {
  const t = await panelT(ICERIK_ISLEM);
  return runAction(
    async () => {
      const ctx = await requirePermission('content.manage');
      await loadPost(ctx, id, t);
      const { error } = await ctx.supabase
        .from('posts')
        .update(deleted ? { deleted_at: new Date().toISOString(), status: 'draft' } : { deleted_at: null })
        .eq('id', id);
      assertNoDbError(error);
      invalidateContent(ctx.org.id);
      return null;
    },
    deleted ? t('yazi.copeTasindi') : t('yazi.geriYuklendi'),
  );
}

/** Çöp kutusundaki yazıyı kalıcı olarak siler */
export async function purgePost(id: string): Promise<ActionResult<null>> {
  const t = await panelT(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('content.manage');
    const post = await loadPost(ctx, id, t);
    if (!post.deleted_at) throw new ActionError(t('yazi.yalnizCopte'));
    const { error } = await ctx.supabase.from('posts').delete().eq('id', id);
    assertNoDbError(error);
    if (post.published_at) await moveAddress(ctx, `/blog/${post.slug}`, '/blog');
    invalidateContent(ctx.org.id);
    return null;
  }, t('yazi.silindi'));
}

// -----------------------------------------------------------------------------
// Düzenlenebilir sayfalar (Hakkımızda, Hizmetler, KVKK, Gizlilik, Çerez, Koşullar)
// -----------------------------------------------------------------------------
const PAGE_KEYS = Object.keys(PAGE_DEFINITIONS) as PageKey[];

const makePageSchema = (t: IslemT) => z.object({
  title: requiredText(t, 2, 120, t('alan.baslik')),
  body: markdown(t, 60000).pipe(z.string().min(20, { error: t('sayfa.icerikKisa') })),
  seo_title: optionalText(t, 70),
  seo_description: optionalText(t, 200),
  legal_reviewed: z.boolean().optional(),
});

export type PageInput = z.input<ReturnType<typeof makePageSchema>>;

function assertPageKey(key: string, t: IslemT): asserts key is PageKey {
  if (!PAGE_KEYS.includes(key as PageKey)) throw new NotFoundError(t('sayfa.bulunamadi'));
}

export async function savePage(key: string, raw: PageInput): Promise<ActionResult<{ updatedAt: string }>> {
  const cevir = await panelCevirici();
  const t = cevir(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('content.manage');
    assertPageKey(key, t);
    const input = makePageSchema(t).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    const legal = PAGE_DEFINITIONS[key].legal;
    const { data, error } = await ctx.supabase
      .from('pages')
      .upsert(
        {
          organization_id: ctx.org.id,
          key,
          title: input.title,
          body: input.body,
          seo_title: input.seo_title ?? null,
          seo_description: input.seo_description ?? null,
          // Hukuki metinlerde "hukuk danışmanı inceledi" onayı her kayıtta açıkça verilir
          legal_reviewed: legal ? input.legal_reviewed === true : false,
          updated_by: ctx.user.id,
        },
        { onConflict: 'organization_id,key' },
      )
      .select('updated_at')
      .single();
    assertNoDbError(error);
    invalidateContent(ctx.org.id);
    return { updatedAt: data!.updated_at };
  }, t('sayfa.kaydedildi'));
}

/** Kaydı siler; sitede yeniden varsayılan şablon gösterilir */
export async function resetPage(key: string): Promise<ActionResult<null>> {
  const t = await panelT(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('content.manage');
    assertPageKey(key, t);
    const { error } = await ctx.supabase.from('pages').delete().eq('organization_id', ctx.org.id).eq('key', key);
    assertNoDbError(error);
    invalidateContent(ctx.org.id);
    return null;
  }, t('sayfa.sablonaDondu'));
}

// -----------------------------------------------------------------------------
// Bölge sayfaları (/bolgeler/{slug})
// -----------------------------------------------------------------------------
const makeFaqSchema = (t: IslemT) => z.object({
  q: requiredText(t, 5, 300, t('alan.soru')),
  a: requiredText(t, 5, 2000, t('alan.yanit')),
});

const optionalId = z
  .union([z.number(), z.string()])
  .nullable()
  .optional()
  .transform((v) => (v === '' || v === null || v === undefined ? null : Number(v)))
  .pipe(z.number().int().positive().nullable());

const makeRegionSchema = (t: IslemT) => z
  .object({
    name: requiredText(t, 2, 80, t('alan.bolgeAdi')),
    slug: z
      .string()
      .max(120, { error: t('adresUzun') })
      .optional()
      .transform((v) => (v && v.trim() ? slugify(v, 80) : '')),
    city_id: z.coerce.number({ error: t('ilSecin') }).int().positive({ error: t('ilSecin') }),
    district_id: optionalId,
    neighborhood_id: optionalId,
    intro: optionalText(t, 600),
    body: markdown(t, 20000),
    faqs: z.array(makeFaqSchema(t)).max(20, { error: t('soruSiniri') }).default([]),
    seo_title: optionalText(t, 70),
    seo_description: optionalText(t, 200),
    status: contentStatus(t),
    sort_order: z.coerce.number().int().min(0).max(100000).default(0),
  })
  .superRefine((v, issue) => {
    if (v.neighborhood_id && !v.district_id) {
      issue.addIssue({ code: 'custom', path: ['neighborhood_id'], message: t('onceIlce') });
    }
  });

export type RegionInput = z.input<ReturnType<typeof makeRegionSchema>>;

async function loadRegion(ctx: OrgContext, id: string, t: IslemT) {
  if (!isUuid(id)) throw new NotFoundError(t('bolge.bulunamadi'));
  const { data, error } = await ctx.supabase
    .from('region_pages')
    .select('id, organization_id, slug, status, name')
    .eq('id', id)
    .maybeSingle();
  assertNoDbError(error);
  if (!data || data.organization_id !== ctx.org.id) throw new NotFoundError(t('bolge.yetkiYok'));
  return data;
}

export async function saveRegionPage(id: string | null, raw: RegionInput): Promise<ActionResult<{ id: string; slug: string }>> {
  const cevir = await panelCevirici();
  const t = cevir(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('content.manage');
    const input = makeRegionSchema(t).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    const slug = input.slug || slugify(input.name, 80);
    if (!slug) throw new ActionError(t('kontrolEdin'), 'validation', { slug: [t('adresGecersiz')] });

    const fields = {
      name: input.name,
      slug,
      city_id: input.city_id,
      district_id: input.district_id,
      neighborhood_id: input.district_id ? input.neighborhood_id : null,
      intro: input.intro ?? null,
      body: input.body,
      faqs: input.faqs,
      seo_title: input.seo_title ?? null,
      seo_description: input.seo_description ?? null,
      status: input.status,
      sort_order: input.sort_order,
    };

    const existing = id ? await loadRegion(ctx, id, t) : null;
    const query = existing
      ? ctx.supabase.from('region_pages').update(fields).eq('id', existing.id)
      : ctx.supabase.from('region_pages').insert({ ...fields, organization_id: ctx.org.id });
    const { data, error } = await query.select('id, slug').single();
    if (error?.code === '23505') {
      throw new ActionError(t('kontrolEdin'), 'validation', { slug: [t('adresKullaniliyor')] });
    }
    assertNoDbError(error);
    if (existing && existing.status === 'published' && existing.slug !== data!.slug) {
      await moveAddress(ctx, `/bolgeler/${existing.slug}`, `/bolgeler/${data!.slug}`);
    }
    invalidateContent(ctx.org.id);
    return { id: data!.id, slug: data!.slug };
  }, t('bolge.kaydedildi'));
}

export async function deleteRegionPage(id: string): Promise<ActionResult<null>> {
  const t = await panelT(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('content.manage');
    const region = await loadRegion(ctx, id, t);
    const { error } = await ctx.supabase.from('region_pages').delete().eq('id', region.id);
    assertNoDbError(error);
    if (region.status === 'published') await moveAddress(ctx, `/bolgeler/${region.slug}`, '/bolgeler');
    invalidateContent(ctx.org.id);
    return null;
  }, t('bolge.silindi'));
}

// -----------------------------------------------------------------------------
// Yönlendirmeler (seo.manage)
// -----------------------------------------------------------------------------
const RESERVED_PREFIXES = ['/admin', '/api', '/platform', '/_next', '/onizleme', '/koleksiyon', '/s'];

function normalizePath(value: string): string {
  let p = value.trim();
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p;
}

const makeFromPath = (t: IslemT) => z
  .string()
  .max(400, { error: t('yonlendirme.adresUzun') })
  .refine((v) => !/^[a-z][a-z0-9+.-]*:/i.test(v.trim()), { error: t('yonlendirme.yalnizYol') })
  .transform(normalizePath)
  .refine((v) => v !== '/', { error: t('yonlendirme.anaSayfa') })
  .refine((v) => /^\/(?![/\\])[^\s?#<>"'\\]*$/.test(v), { error: t('yonlendirme.bosluk') })
  .refine((v) => !RESERVED_PREFIXES.some((prefix) => v === prefix || v.startsWith(`${prefix}/`)), {
    error: t('yonlendirme.sistem'),
  });

const makeToPath = (t: IslemT) => z
  .string()
  .max(400, { error: t('yonlendirme.adresUzun') })
  .refine((v) => !/^[a-z][a-z0-9+.-]*:/i.test(v.trim()), { error: t('yonlendirme.siteIci') })
  .transform(normalizePath)
  // "//alanadi.com" tarayıcıda başka siteye gider (açık yönlendirme) → reddedilir
  .refine((v) => /^\/(?![/\\])[^\s<>"'\\]*$/.test(v), { error: t('yonlendirme.siteIciGecersiz') });

const makeRedirectSchema = (t: IslemT) => z
  .object({
    from_path: makeFromPath(t),
    to_path: makeToPath(t),
    status_code: z.coerce.number().refine((v) => [301, 302, 307, 308].includes(v), { error: t('yonlendirme.turGecersiz') }),
  })
  .refine((v) => v.from_path !== v.to_path, { error: t('yonlendirme.ayniAdres'), path: ['to_path'] });

export type RedirectInput = z.input<ReturnType<typeof makeRedirectSchema>>;

export async function saveRedirect(id: number | null, raw: RedirectInput): Promise<ActionResult<{ id: number }>> {
  const cevir = await panelCevirici();
  const t = cevir(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('seo.manage');
    const input = makeRedirectSchema(t).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    const db = ctx.supabase;

    // Döngü: hedef adres, kaynağa geri yönlenen bir kural ise reddedilir
    const { data: loop } = await db
      .from('redirects')
      .select('id')
      .eq('organization_id', ctx.org.id)
      .eq('from_path', input.to_path.split(/[?#]/)[0])
      .eq('to_path', input.from_path)
      .maybeSingle();
    if (loop) throw new ActionError(t('yonlendirme.dongu'), 'validation', { to_path: [t('yonlendirme.donguAlan')] });

    if (id !== null) {
      if (!Number.isSafeInteger(id) || id <= 0) throw new NotFoundError(t('yonlendirme.bulunamadi'));
      const { data: row } = await db.from('redirects').select('id, organization_id').eq('id', id).maybeSingle();
      if (!row || row.organization_id !== ctx.org.id) throw new NotFoundError(t('yonlendirme.yetkiYok'));
    }
    const query = id !== null
      ? db.from('redirects').update(input).eq('id', id)
      : db.from('redirects').insert({ ...input, organization_id: ctx.org.id });
    const { data, error } = await query.select('id').single();
    if (error?.code === '23505') {
      throw new ActionError(t('kontrolEdin'), 'validation', { from_path: [t('yonlendirme.varZaten')] });
    }
    assertNoDbError(error);
    invalidateRedirects(ctx.org.id);
    return { id: data!.id };
  }, t('yonlendirme.kaydedildi'));
}

export async function deleteRedirect(id: number): Promise<ActionResult<null>> {
  const t = await panelT(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('seo.manage');
    if (!Number.isSafeInteger(id) || id <= 0) throw new NotFoundError(t('yonlendirme.bulunamadi'));
    const { data, error } = await ctx.supabase.from('redirects').delete().eq('id', id).eq('organization_id', ctx.org.id).select('id');
    assertNoDbError(error);
    if (!data?.length) throw new NotFoundError(t('yonlendirme.yetkiYok'));
    invalidateRedirects(ctx.org.id);
    return null;
  }, t('yonlendirme.silindi'));
}

// -----------------------------------------------------------------------------
// Site geneli SEO ayarları (seo.manage)
// -----------------------------------------------------------------------------

/** Google doğrulama: kod veya tam <meta> etiketi yapıştırılabilir */
function extractVerification(value: string): string {
  const v = value.trim();
  const fromMeta = /content\s*=\s*["']([^"']+)["']/i.exec(v);
  return (fromMeta ? fromMeta[1] : v).trim();
}

const makeSeoSchema = (t: IslemT) => z.object({
  seo_title: optionalText(t, 70),
  seo_description: optionalText(t, 200),
  og_image_url: z
    .string()
    .trim()
    .max(500, { error: t('adresUzun') })
    .refine((v) => v === '' || /^https:\/\/[^\s<>"']+$/i.test(v), { error: t('seo.gorselAdresi') })
    .transform((v) => v || null)
    .nullable()
    .optional(),
  google_site_verification: z
    .string()
    .max(500)
    .transform(extractVerification)
    .refine((v) => v === '' || /^[A-Za-z0-9_-]{10,100}$/.test(v), { error: t('seo.dogrulamaKodu') })
    .transform((v) => v || null)
    .nullable()
    .optional(),
});

export type SeoSettingsInput = z.input<ReturnType<typeof makeSeoSchema>>;

/**
 * Site geneli SEO ayarları — P0.3: TASLAĞA yazılır (ortak servis saveSeoDraft; ayrı bir SEO yayın
 * sistemi yok). Canlı site, /admin/site'taki "Yayınla" ile (marka, ana sayfa ve SEO birlikte, tek
 * işlemde) değişir; önizlemede hemen görünür; sürüm geçmişinden geri alınabilir. seo.manage yetkisi
 * yeter (editör taslağı yazar; yayın settings.manage ister). Organizasyon oturumdan gelir.
 */
export async function saveSeoSettings(raw: SeoSettingsInput, expected?: string | null): Promise<ActionResult<SavedDraft>> {
  const cevir = await panelCevirici();
  const t = cevir(ICERIK_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('seo.manage');
    const input = makeSeoSchema(t).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    const draftToken = await saveSeoDraft(
      ctx.supabase,
      ctx.org.id,
      {
        title: input.seo_title ?? null,
        description: input.seo_description ?? null,
        googleSiteVerification: input.google_site_verification ?? null,
        ...(input.og_image_url !== undefined ? { ogImageUrl: input.og_image_url } : {}),
      },
      expected,
    );
    revalidatePath('/admin', 'layout');
    return { draftToken };
  }, t('seo.kaydedildi'));
}
