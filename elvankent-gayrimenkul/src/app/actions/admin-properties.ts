'use server';

import { redirect } from 'next/navigation';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { readOrThrow } from '@/lib/supabase/read';
import {
  featureIdsSchema,
  locationSchema,
  propertyPatchSchema,
  type PrivateLocation,
  type PropertyPatch,
} from '@/modules/properties/admin';
import { istanbulDayEnd } from '@/modules/billing/istanbul-day';
import { isClosedStatus } from '@/modules/properties/closed-day';
import type { ListingStatus } from '@/modules/properties/constants';
import { readListingParts, writeListingParts } from '@/modules/properties/duplicate';
import { LISTING_EXTRA_COLUMNS } from '@/modules/properties/listing-extras';
import { missingInfo, type MissingInfoRow, type MissingItem } from '@/modules/properties/missing-info';
import { ActionError, assertNoDbError, mapDbError, NotFoundError, PartialSuccess, runAction, toActionFailure, type ActionResult } from '@/platform/actions';
import { requirePermission, type OrgContext } from '@/platform/auth/session';
import { SITE_ONLY_ADDRESS_MESSAGE } from '@/platform/features/site-only';
import { getTenant } from '@/platform/tenant/tenant';
import type { TablesInsert } from '@/types/supabase';

function invalidate(orgId: string) {
  updateTag(cacheTags.properties(orgId));
  updateTag(cacheTags.redirects(orgId));
}

async function loadOwned(ctx: OrgContext, id: string) {
  if (!isUuid(id)) throw new NotFoundError('İlan bulunamadı.');
  const { data, error } = await ctx.supabase
    .from('properties')
    .select('id, organization_id, updated_at, deleted_at, status, listing_type, title')
    .eq('id', id)
    .maybeSingle();
  assertNoDbError(error);
  // Kullanıcının aktif organizasyonu dışındaki ilanlar (RLS izin verse bile) işlenmez
  if (!data || data.organization_id !== ctx.org.id) throw new NotFoundError('İlan bulunamadı veya erişim yetkiniz yok.');
  return data;
}

export interface CreatePropertyState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

const createSchema = z.object({
  // KT-10: oluşturma ve düzenleme aynı başlık kuralını kullanır (etiket temizliği dahil)
  title: propertyPatchSchema.shape.title.unwrap(),
  listing_type: z.enum(['sale', 'rent'], { error: 'İlan türünü seçin.' }),
  property_type_id: z.coerce.number({ error: 'Emlak tipini seçin.' }).int().positive({ error: 'Emlak tipini seçin.' }),
});

/** Yeni ilan: taslak oluşturulur ve sihirbaza yönlendirilir (sonraki adımlar otomatik kaydedilir) */
export async function createProperty(_prev: CreatePropertyState, formData: FormData): Promise<CreatePropertyState> {
  const parsed = createSchema.safeParse({
    title: formData.get('title'),
    listing_type: formData.get('listing_type'),
    property_type_id: formData.get('property_type_id'),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: 'Lütfen işaretli alanları kontrol edin.', fieldErrors };
  }
  let id: string;
  try {
    const ctx = await requirePermission('properties.create');
    const [{ data: type }, { data: settings }] = await Promise.all([
      readOrThrow('Emlak tipleri', ctx.supabase.from('property_types').select('category').eq('id', parsed.data.property_type_id).maybeSingle()),
      readOrThrow('Ofis ayarları', ctx.supabase.from('organization_settings').select('default_location_precision').eq('organization_id', ctx.org.id).maybeSingle()),
    ]);
    if (!type) return { fieldErrors: { property_type_id: 'Geçersiz emlak tipi.' } };
    const { data, error } = await ctx.supabase
      .from('properties')
      .insert({
        organization_id: ctx.org.id,
        title: parsed.data.title,
        listing_type: parsed.data.listing_type,
        property_type_id: parsed.data.property_type_id,
        category: type.category,
        // Şirket ayarlarındaki varsayılan konum gösterimi (Ayarlar › İlan varsayılanları)
        location_precision: settings?.default_location_precision ?? 'approximate',
        // Veritabanı tetikleyicisi üretir (benzersiz adres ve EKG-2026-0001 biçiminde ilan no)
        slug: '',
        reference_no: '',
        status: 'draft',
        created_by: ctx.user.id,
      })
      .select('id')
      .single();
    if (error) return { error: mapDbError(error) };
    id = data.id;
    invalidate(ctx.org.id);
  } catch (error) {
    return { error: toActionFailure(error).error };
  }
  redirect(`/admin/ilanlar/${id}?adim=konum`);
}

export interface SaveInput {
  patch?: PropertyPatch;
  location?: PrivateLocation;
  featureIds?: number[];
  /** Düzenlemeye başlanan sürüm: başkası arada kaydetmişse üzerine yazılmaz */
  expectedUpdatedAt: string;
}

export interface SaveResult {
  updatedAt: string;
  slug: string;
}

/**
 * Ada / parsel, konum gizliliği geçişinden sonra kapalı property_parcels tablosunda durur; properties sütunları yalnız giriş
 * kapısıdır: null "dokunma", '' "sil" demektir. Geçişten önceki şemada '' boş değer olarak saklanır (panelde aynı görünür).
 */
function parcelWrite(patch: PropertyPatch): Pick<PropertyPatch, 'block_no' | 'parcel_no'> {
  return {
    ...('block_no' in patch ? { block_no: patch.block_no ?? '' } : {}),
    ...('parcel_no' in patch ? { parcel_no: patch.parcel_no ?? '' } : {}),
  };
}

async function saveLocation(ctx: OrgContext, id: string, location: PrivateLocation) {
  const { data: prop } = await readOrThrow('İlanlar', ctx.supabase.from('properties').select('location_precision').eq('id', id).single());
  const { error } = await ctx.supabase.from('property_locations').upsert(
    {
      property_id: id,
      organization_id: ctx.org.id,
      address: location.address,
      latitude: location.latitude,
      longitude: location.longitude,
      precision: prop?.location_precision ?? 'approximate',
    },
    { onConflict: 'property_id' },
  );
  assertNoDbError(error);
}

async function saveFeatures(ctx: OrgContext, id: string, ids: number[]) {
  // Yalnız fark yazılır (P3-2): değişmeyen özellik silinip yeniden eklenmez; eşleşme olayları gereksiz yere pasife düşüp
  // "yeniden uygun" olmaz, ikinci istek başarısız olursa da mevcut özellikler kaybolmaz
  const { data: current, error: curError } = await ctx.supabase.from('property_features').select('feature_id').eq('property_id', id);
  assertNoDbError(curError);
  const have = new Set((current ?? []).map((r) => r.feature_id));
  const removed = [...have].filter((f) => !ids.includes(f));
  const added = ids.filter((f) => !have.has(f));
  if (removed.length) {
    const { error: delError } = await ctx.supabase.from('property_features').delete().eq('property_id', id).in('feature_id', removed);
    assertNoDbError(delError);
  }
  if (added.length) {
    const { error } = await ctx.supabase
      .from('property_features')
      .insert(added.map((feature_id) => ({ property_id: id, feature_id, organization_id: ctx.org.id })));
    assertNoDbError(error);
  }
}

/**
 * Otomatik kaydetme. İyimser eşzamanlılık: `updated_at` değişmişse (başka bir
 * kullanıcı/sekme kaydetmiş) kayıt yapılmaz ve "conflict" döner.
 */
export async function saveProperty(id: string, input: SaveInput): Promise<ActionResult<SaveResult>> {
  return runAction(async () => {
    const ctx = await requirePermission('properties.update');
    const current = await loadOwned(ctx, id);
    if (current.deleted_at) throw new ActionError('Bu ilan çöp kutusunda. Düzenlemek için önce geri yükleyin.', 'deleted');
    if (current.updated_at !== input.expectedUpdatedAt) {
      throw new ActionError('Bu ilan siz düzenlerken başka bir oturumda değiştirildi. Son hali yüklenecek.', 'conflict');
    }

    const patch = input.patch ? propertyPatchSchema.parse(input.patch) : {};
    const location = input.location ? locationSchema.parse(input.location) : null;
    const featureIds = input.featureIds ? [...new Set(featureIdsSchema.parse(input.featureIds))] : null;
    // Kipte adres notu hiçbir alan yazılmadan reddedilir (veritabanı da reddeder)
    if (ctx.siteOnly && location?.address) throw new ActionError(SITE_ONLY_ADDRESS_MESSAGE, 'site_only_mode');
    if ('is_featured' in patch || 'show_on_homepage' in patch) {
      if (!ctx.can('properties.publish')) throw new ActionError('Öne çıkarma ve ana sayfa vitrini için yayın yetkisi gerekir.', 'forbidden');
    }
    if (patch.og_media_id) {
      const { data: media } = await readOrThrow('Görseller', ctx.supabase.from('media_assets').select('property_id, status').eq('id', patch.og_media_id).maybeSingle());
      if (!media || media.property_id !== id || media.status !== 'ready') throw new ActionError('Paylaşım görseli bu ilana ait olmalıdır.');
    }

    // Yalnız konum ya da özellik değişse de sürüm (updated_at) ilerler: eşzamanlı değişiklik sessizce silinmez, çakışma verir
    if (Object.keys(patch).length > 0 || location || featureIds) {
      const { data, error } = await ctx.supabase
        .from('properties')
        .update({ ...patch, ...parcelWrite(patch), updated_by: ctx.user.id })
        .eq('id', id)
        .eq('updated_at', input.expectedUpdatedAt)
        .select('id');
      assertNoDbError(error);
      if (!data?.length) throw new ActionError('Bu ilan siz düzenlerken başka bir oturumda değiştirildi. Son hali yüklenecek.', 'conflict');
    }

    // Bu noktadan sonra sürüm ilerlemiştir: konum ya da özellik yazılamazsa yeni sürüm uyarıyla döner, yoksa yeniden deneme sahte çakışma verirdi
    let failed: string | null = null;
    try {
      if (location) await saveLocation(ctx, id, location);
      if (featureIds) await saveFeatures(ctx, id, featureIds);
    } catch (error) {
      failed = toActionFailure(error).error;
    }

    const { data: fresh, error: freshError } = await ctx.supabase.from('properties').select('updated_at, slug').eq('id', id).single();
    assertNoDbError(freshError);
    if (!fresh) throw new NotFoundError();
    invalidate(ctx.org.id);
    const result = { updatedAt: fresh.updated_at, slug: fresh.slug };
    return failed ? new PartialSuccess(result, failed) : result;
  });
}

const statusSchema = z.enum(['draft', 'pending', 'published', 'sold', 'rented', 'archived']);

/** Durum değişikliği (yayınla, onaya gönder, satıldı...). Kurallar veritabanında da uygulanır. */
export async function setPropertyStatus(id: string, status: ListingStatus, expectedUpdatedAt: string): Promise<ActionResult<SaveResult>> {
  return runAction(async () => {
    const next = statusSchema.parse(status);
    const needsPublish = ['published', 'sold', 'rented'].includes(next);
    const ctx = await requirePermission(needsPublish ? 'properties.publish' : 'properties.update');
    const current = await loadOwned(ctx, id);
    if (current.deleted_at) throw new ActionError('Çöp kutusundaki ilanın durumu değiştirilemez.');
    if (current.updated_at !== expectedUpdatedAt) {
      throw new ActionError('Bu ilan siz düzenlerken başka bir oturumda değiştirildi. Son hali yüklenecek.', 'conflict');
    }
    if (['published', 'sold', 'rented'].includes(current.status) && !ctx.can('properties.publish')) {
      throw new ActionError('Yayındaki ilanların durumunu değiştirme yetkiniz yok.', 'forbidden');
    }
    const { data, error } = await ctx.supabase
      .from('properties')
      .update({ status: next, updated_by: ctx.user.id })
      .eq('id', id)
      .eq('updated_at', expectedUpdatedAt)
      .select('updated_at, slug');
    assertNoDbError(error);
    if (!data?.length) throw new ActionError('Bu ilan siz düzenlerken başka bir oturumda değiştirildi.', 'conflict');
    invalidate(ctx.org.id);
    return { updatedAt: data[0].updated_at, slug: data[0].slug };
  });
}

/** Satış / kiralama gününü düzeltir. Kurallar (gelecek olamaz, ilanın oluşturulduğu günden önce olamaz, yetki) veritabanındadır; işlem kaydına düşer */
export async function setClosedDate(id: string, day: string, expectedUpdatedAt: string): Promise<ActionResult<{ updatedAt: string }>> {
  return runAction(async () => {
    if (!istanbulDayEnd(day)) throw new ActionError('Geçerli bir tarih seçin.', 'invalid_day');
    const ctx = await requirePermission('properties.publish');
    const current = await loadOwned(ctx, id);
    if (!isClosedStatus(current.status)) throw new ActionError('Tarih yalnız satılmış ya da kiralanmış ilanda düzeltilir.');
    const { data, error } = await ctx.supabase
      .from('properties')
      .update({ closed_on: day, updated_by: ctx.user.id })
      .eq('id', id)
      .eq('updated_at', expectedUpdatedAt)
      .select('updated_at');
    assertNoDbError(error);
    if (!data?.length) throw new ActionError('Bu ilan başka bir oturumda değiştirildi. Sayfayı yenileyip tekrar deneyin.', 'conflict');
    invalidate(ctx.org.id);
    return { updatedAt: data[0].updated_at };
  });
}

const BULK_ACTIONS = ['publish', 'archive', 'delete', 'restore', 'feature', 'unfeature', 'purge'] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

const BULK_PERMISSION: Record<BulkAction, 'properties.publish' | 'properties.delete' | 'properties.update'> = {
  publish: 'properties.publish',
  archive: 'properties.publish',
  feature: 'properties.publish',
  unfeature: 'properties.publish',
  delete: 'properties.delete',
  restore: 'properties.delete',
  purge: 'properties.delete',
};

export interface BulkResult {
  done: number;
  failed: { id: string; error: string }[];
  /** Doluysa hiçbir ilana işlem yapılmadı: ilan başına boş kalan bilgiler; onaylanırsa aynı istek `missingSeen` ile gelir */
  missingInfo?: { id: string; label: string; missing: MissingItem[] }[];
}

const MISSING_COLUMNS = 'id, category, gross_m2, net_m2, block_no, parcel_no';

/** İlan başına boş kalan bilgiler. Yeni sütunlar yoksa (geçiş uygulanmamış) onlarsız okunur ve sorulmaz */
async function missingOf(ctx: OrgContext, ids: string[]): Promise<Map<string, MissingItem[]>> {
  if (!ids.length) return new Map();
  const read = (columns: string) => ctx.supabase.from('properties').select(columns).eq('organization_id', ctx.org.id).in('id', ids);
  const [first, parcels, tenant] = await Promise.all([
    read(`${MISSING_COLUMNS}, ${LISTING_EXTRA_COLUMNS.join(', ')}`),
    readOrThrow('Ada ve parsel', ctx.supabase.from('property_parcels').select('property_id, block_no, parcel_no').in('property_id', ids), { pendingSchema: true }),
    getTenant(ctx.org.slug).catch(() => null),
  ]);
  const { data, error } = first.error?.code === '42703' ? await read(MISSING_COLUMNS) : first;
  assertNoDbError(error);
  const parcelOf = new Map((parcels.data ?? []).map((p) => [p.property_id, { block_no: p.block_no, parcel_no: p.parcel_no }]));
  const rows = (data ?? []) as unknown as (MissingInfoRow & { id: string })[];
  return new Map(rows.map((r) => [r.id, missingInfo({ ...r, ...parcelOf.get(r.id) }, { license: !tenant || Boolean(tenant.settings.license_no) })]));
}

/** Toplu işlem: her ilan ayrı alt işlemde; başarısız olanlar gerekçesiyle raporlanır */
export async function bulkPropertyAction(ids: string[], action: BulkAction, missingSeen = false): Promise<ActionResult<BulkResult>> {
  return runAction(async () => {
    const act = z.enum(BULK_ACTIONS).parse(action);
    const list = z.array(z.uuid()).min(1, { error: 'İlan seçilmedi.' }).max(100, { error: 'Tek seferde en fazla 100 ilan seçilebilir.' }).parse(ids);
    const ctx = await requirePermission(BULK_PERMISSION[act]);
    // Yalnızca aktif organizasyonun ilanları işlenir
    const { data: owned, error: ownedError } = await ctx.supabase.from('properties').select('id, reference_no, title, status').eq('organization_id', ctx.org.id).in('id', list);
    assertNoDbError(ownedError);
    // Siteye çıkacak ilanlar: yayınlanan ya da çöpten yayındaki hâline dönen
    if ((act === 'publish' || act === 'restore') && missingSeen !== true) {
      const listed = (owned ?? []).filter((r) => (act === 'publish') === (r.status !== 'published'));
      const missing = await missingOf(ctx, listed.map((r) => r.id));
      const warnings = listed.map((r) => ({ id: r.id, label: `${r.reference_no} · ${r.title}`, missing: missing.get(r.id) ?? [] })).filter((r) => r.missing.length > 0);
      if (warnings.length) return { done: 0, failed: [], missingInfo: warnings };
    }
    const ownedIds = (owned ?? []).map((r) => r.id);
    const { data, error } = await ctx.supabase.rpc('bulk_property_action', { p_ids: ownedIds, p_action: act });
    assertNoDbError(error);
    const result = data as unknown as { ok: string[]; failed: { id: string; error: string; detail?: string; hint?: string }[] };
    invalidate(ctx.org.id);
    return {
      done: result.ok.length,
      failed: [
        ...list.filter((i) => !ownedIds.includes(i)).map((i) => ({ id: i, error: 'İlan bulunamadı.' })),
        ...result.failed.map((f) => ({
          id: f.id,
          error:
            f.error === 'not_found_or_forbidden'
              ? 'İşlem bu ilana uygulanamadı.'
              : mapDbError({ message: f.error, details: f.detail ?? null, hint: f.hint ?? null }),
        })),
      ],
    };
  });
}

/** İlanı kopyala: fotoğraflar, video ve sanal tur hariç tüm bilgilerle yeni taslak */
export async function duplicateProperty(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await requirePermission('properties.create');
    await loadOwned(ctx, id);
    const [{ data: source, error }, { data: parcel, error: parcelError }] = await Promise.all([
      ctx.supabase.from('properties').select('*').eq('id', id).single(),
      ctx.supabase.from('property_parcels').select('block_no, parcel_no').eq('property_id', id).maybeSingle(),
    ]);
    assertNoDbError(error);
    // Yalnız "tablo yok" (geçişten önceki şema) yok sayılır; başka hatada ada / parselsiz kopya oluşmaz
    if (parcelError && !['42P01', 'PGRST205'].includes(parcelError.code)) assertNoDbError(parcelError);
    if (!source) throw new NotFoundError();
    const parts = await readListingParts(ctx.supabase, id);
    const omit = new Set([
      'id', 'slug', 'reference_no', 'status', 'published_at', 'created_at', 'updated_at', 'deleted_at', 'deleted_by', 'updated_by',
      'status_changed_at', 'closed_on', 'price_previous', 'price_changed_at', 'price_dropped_at', 'price_previous_currency', 'og_media_id', 'is_featured', 'show_on_homepage',
      // Video ve sanal tur, fotoğraf gibi o taşınmazın görüntüsüdür: başka dairenin ilanına taşınmaz
      'video_ref', 'tour_ref',
      'is_demo', 'floor_position', 'rooms_label', 'public_latitude', 'public_longitude', 'created_by',
    ]);
    const copy = Object.fromEntries(Object.entries(source).filter(([k]) => !omit.has(k)));
    const title = `${source.title} (kopya)`.slice(0, 120);
    const insert = { ...copy, ...parcel, title, slug: '', reference_no: '', status: 'draft', created_by: ctx.user.id } as TablesInsert<'properties'>;
    const { data: created, error: insertError } = await ctx.supabase.from('properties').insert(insert).select('id').single();
    assertNoDbError(insertError);
    if (!created) throw new ActionError('İlan kopyalanamadı.');
    const missing = await writeListingParts(ctx.supabase, ctx.org.id, created.id, {
      ...parts,
      location: parts.location && { ...parts.location, ...(ctx.siteOnly ? { address: null } : {}) },
    });
    invalidate(ctx.org.id);
    if (missing.length) return new PartialSuccess({ id: created.id }, `İlan kopyalandı ama şu bilgiler aktarılamadı: ${missing.join(', ')}. Yeni taslakta elle tamamlayın.`);
    return { id: created.id };
  }, 'İlan kopyalandı. Fotoğraf, video ve sanal turu yeni taslağa ekleyebilirsiniz.');
}
