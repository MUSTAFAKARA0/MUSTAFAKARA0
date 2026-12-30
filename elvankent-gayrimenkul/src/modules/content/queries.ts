import 'server-only';
import { cache } from 'react';
import { cacheTags } from '@/lib/cache-tags';
import { isSupabaseConfigured } from '@/lib/env';
import { siteReader } from '@/site-config/site-reader';
import { one } from '@/lib/utils';
import { readOrThrow } from '@/lib/supabase/read';
import { openBlanks, placeholderValues, visitorText } from '@/modules/content/blanks';
import { PAGE_DEFINITIONS, pageTemplate, type PageKey } from '@/modules/content/default-pages';
import type { MediaSource } from '@/modules/media/variants';
import type { Tenant } from '@/platform/tenant/tenant';

async function client(orgId: string) {
  return (await siteReader(orgId, [cacheTags.content(orgId)])).db;
}

/** Yayındaki yazılar. İleri tarihli yazıyı ziyaretçiye RLS göstermez; önizlemede koşul burada yazılır (anonim istekte adres değişirdi, önbellek tutmazdı) */
async function publishedPosts<const Q extends string>(orgId: string, columns: Q, options?: { count: 'exact' }) {
  const { db, privileged } = await siteReader(orgId, [cacheTags.content(orgId)]);
  const query = db.from('posts').select(columns, options).eq('organization_id', orgId).eq('status', 'published').is('deleted_at', null).eq('cover.status', 'ready');
  return { query: privileged ? query.lte('published_at', new Date().toISOString()) : query };
}

export interface ContentPage {
  key: PageKey;
  path: string;
  title: string;
  body: string;
  description: string;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: string | null;
  /** Yasal metin taslak: ofis henüz onaylamadı (legal_reviewed) ya da içinde doldurulmamış yer var */
  needsLegalReview: boolean;
  isTemplate: boolean;
}

/** Düzenlenebilir sayfa (kayıt yoksa şablon) */
export const getContentPage = cache(async (tenant: Tenant, key: PageKey): Promise<ContentPage> => {
  const def = PAGE_DEFINITIONS[key];
  let row: {
    title: string;
    body: string;
    seo_title: string | null;
    seo_description: string | null;
    updated_at: string;
    legal_reviewed: boolean;
  } | null = null;
  if (isSupabaseConfigured()) {
    const { data, error } = await (await client(tenant.id))
      .from('pages')
      .select('title, body, seo_title, seo_description, updated_at, legal_reviewed')
      .eq('organization_id', tenant.id)
      .eq('key', key)
      .maybeSingle();
    // Okunamayan sayfanın yerine şablon gösterilmez: ofisin yayımladığı metin değişmiş sanılırdı
    if (error) throw new Error(`Sayfa metni yüklenemedi: ${error.message}`);
    row = data;
  }
  const values = placeholderValues(tenant);
  // Kip yalnız kesin okunduysa: okuma hatasında eksik değil, geniş metin gösterilir
  const base = pageTemplate(key, tenant.siteOnlyConfirmed);
  const template = key === 'about' && !values.hizmet_bolgesi ? base.replace(', {{hizmet_bolgesi}}', '').replace(' {{hizmet_bolgesi}}', '') : base;
  const source = row?.body ?? template;
  return {
    key,
    path: def.path,
    title: row?.title ?? def.title,
    body: visitorText(source, values, def.legal),
    description: def.description,
    seoTitle: row?.seo_title ?? null,
    seoDescription: row?.seo_description ?? null,
    updatedAt: row?.updated_at ?? null,
    needsLegalReview: def.legal && (!row?.legal_reviewed || openBlanks(source, values).length > 0),
    isTemplate: !row,
  };
});

export interface PostSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  publishedAt: string;
  cover: MediaSource | null;
}

export interface Post extends PostSummary {
  body: string;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: string;
}

const POST_COVER = 'cover:media_assets!posts_cover_media_id_fkey(public_base, legacy_path, variant_widths, width, height, blur_data_url, alt_text)';

export async function getPublishedPosts(orgId: string, limit = 24): Promise<PostSummary[]> {
  if (!isSupabaseConfigured()) return [];
  const { query } = await publishedPosts(orgId, `id, slug, title, excerpt, published_at, ${POST_COVER}`);
  const { data, error } = await query
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Yazılar yüklenemedi: ${error.message}`);
  return (data ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    publishedAt: p.published_at ?? '',
    cover: one(p.cover as MediaSource | MediaSource[] | null),
  }));
}

export const POSTS_PAGE_SIZE = 12;

/** Blog listesi (sayfalı): yayındaki yazılar, en yeni önce */
export async function getPostsPage(orgId: string, page: number): Promise<{ items: PostSummary[]; total: number; pageCount: number }> {
  if (!isSupabaseConfigured()) return { items: [], total: 0, pageCount: 0 };
  const from = (Math.max(1, page) - 1) * POSTS_PAGE_SIZE;
  const { query } = await publishedPosts(orgId, `id, slug, title, excerpt, published_at, ${POST_COVER}`, { count: 'exact' });
  const { data, error, count } = await query
    .order('published_at', { ascending: false })
    .order('id')
    .range(from, from + POSTS_PAGE_SIZE - 1);
  const total = count ?? 0;
  if (error) {
    if (error.code === 'PGRST103') return { items: [], total, pageCount: Math.ceil(total / POSTS_PAGE_SIZE) };
    throw new Error(`Yazılar yüklenemedi: ${error.message}`);
  }
  return {
    items: (data ?? []).map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      publishedAt: p.published_at ?? '',
      cover: one(p.cover as MediaSource | MediaSource[] | null),
    })),
    total,
    pageCount: Math.ceil(total / POSTS_PAGE_SIZE),
  };
}

/** Yazı okuma süresi (dakika, ~200 kelime/dk) */
export function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export const getPostBySlug = cache(async (orgId: string, slug: string): Promise<Post | null> => {
  if (!isSupabaseConfigured()) return null;
  const { query } = await publishedPosts(orgId, `id, slug, title, excerpt, body, published_at, updated_at, seo_title, seo_description, ${POST_COVER}`);
  const { data } = await readOrThrow('Yazılar', query.eq('slug', slug).maybeSingle());
  if (!data) return null;
  return {
    id: data.id,
    slug: data.slug,
    title: data.title,
    excerpt: data.excerpt,
    body: data.body,
    publishedAt: data.published_at ?? data.updated_at,
    updatedAt: data.updated_at,
    seoTitle: data.seo_title,
    seoDescription: data.seo_description,
    cover: one(data.cover as MediaSource | MediaSource[] | null),
  };
});

export interface RegionFaq {
  q: string;
  a: string;
}

export interface RegionPage {
  id: string;
  slug: string;
  name: string;
  intro: string | null;
  body: string;
  faqs: RegionFaq[];
  seoTitle: string | null;
  seoDescription: string | null;
  cityId: number;
  districtId: number | null;
  neighborhoodId: number | null;
  citySlug: string;
  districtSlug: string | null;
  neighborhoodSlug: string | null;
  cityName: string;
  districtName: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Nokta hangi düzeyin: mahallenin noktası yoksa ilçe, o da yoksa il merkezi */
  pointLevel: 'neighborhood' | 'district' | 'city' | null;
}

type Loc = { slug: string; name: string; latitude: number | null; longitude: number | null };

const REGION_SELECT =
  'id, slug, name, intro, body, faqs, seo_title, seo_description, city_id, district_id, neighborhood_id, ' +
  'city:cities(slug, name, latitude, longitude), district:districts(slug, name, latitude, longitude), ' +
  'neighborhood:neighborhoods(slug, name, latitude, longitude)';

function parseFaqs(value: unknown): RegionFaq[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((f): f is RegionFaq => Boolean(f) && typeof f === 'object' && typeof (f as RegionFaq).q === 'string' && typeof (f as RegionFaq).a === 'string')
    .slice(0, 20);
}

type RegionRow = {
  id: string;
  slug: string;
  name: string;
  intro: string | null;
  body: string;
  faqs: unknown;
  seo_title: string | null;
  seo_description: string | null;
  city_id: number;
  district_id: number | null;
  neighborhood_id: number | null;
  city: Loc | Loc[] | null;
  district: Loc | Loc[] | null;
  neighborhood: Loc | Loc[] | null;
};

function toRegion(r: RegionRow): RegionPage {
  const city = one(r.city);
  const district = one(r.district);
  const neighborhood = one(r.neighborhood);
  const point = ([['neighborhood', neighborhood], ['district', district], ['city', city]] as const).find(
    ([, place]) => place && place.latitude !== null && place.longitude !== null,
  );
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    intro: r.intro,
    body: r.body,
    faqs: parseFaqs(r.faqs),
    seoTitle: r.seo_title,
    seoDescription: r.seo_description,
    cityId: r.city_id,
    districtId: r.district_id,
    neighborhoodId: r.neighborhood_id,
    citySlug: city?.slug ?? '',
    districtSlug: district?.slug ?? null,
    neighborhoodSlug: neighborhood?.slug ?? null,
    cityName: city?.name ?? '',
    districtName: district?.name ?? null,
    latitude: point ? Number(point[1]!.latitude) : null,
    longitude: point ? Number(point[1]!.longitude) : null,
    pointLevel: point?.[0] ?? null,
  };
}

export async function getRegionPages(orgId: string): Promise<RegionPage[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await (await client(orgId))
    .from('region_pages')
    .select(REGION_SELECT)
    .eq('organization_id', orgId)
    .eq('status', 'published')
    .order('sort_order')
    .order('name');
  if (error) throw new Error(`Bölge sayfaları yüklenemedi: ${error.message}`);
  return ((data ?? []) as unknown as RegionRow[]).map(toRegion);
}

export const getRegionPageBySlug = cache(async (orgId: string, slug: string): Promise<RegionPage | null> => {
  if (!isSupabaseConfigured()) return null;
  const { data } = await readOrThrow(
    'Bölge sayfaları',
    (await client(orgId))
      .from('region_pages')
      .select(REGION_SELECT)
      .eq('organization_id', orgId)
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle(),
  );
  return data ? toRegion(data as unknown as RegionRow) : null;
});
