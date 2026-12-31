'use server';

import { randomUUID } from 'node:crypto';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { cacheTags } from '@/lib/cache-tags';
import { createServiceClient } from '@/lib/supabase/server';
import { cleanStoredOriginal } from '@/modules/media/metadata';
import { readOrThrow } from '@/lib/supabase/read';
import { classifyFinalizeError, decideAfterFinalizeError, finalizeMedia, isMissingRpc, markMediaFailed } from '@/modules/media/finalize';
import { countOtherReadyPhotos, isValidReplaceTarget, photoLimitReached } from '@/modules/media/photo-limit';
import { MediaValidationError, processImage, type ProcessedImage } from '@/modules/media/processing';
import { pruneStaleBasesIn, type PrunableBucket } from '@/modules/media/stray-bases';
import {
  ADMIN_MEDIA_FIELDS,
  contentOriginalPath,
  newPublicBase,
  normalizeFileName,
  originalPath,
  removeMediaFiles,
  rotationOf,
  variantPaths,
  type AdminMedia,
  type Rotation,
} from '@/modules/media/server';
import { MEDIA_BUCKETS, MEDIA_LIMITS } from '@/modules/media/variants';
import { ActionError, assertNoDbError, mapDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { requirePermission, type OrgContext } from '@/platform/auth/session';


/** Bu boyutun üzerindeki dosyalar TUS (devam ettirilebilir) protokolüyle yüklenir */
const RESUMABLE_THRESHOLD = 6 * 1024 * 1024;

const LIMIT_MESSAGE = `Bir ilana en fazla ${MEDIA_LIMITS.maxImagesPerProperty} fotoğraf eklenebilir.`;

export interface UploadTicket {
  mediaId: string;
  bucket: string;
  path: string;
  token: string;
  resumable: boolean;
  /** Orijinal depoda zaten var (yükleme tamamlanmış ama istemci haber alamamış): yükleme atlanır, işlemeye geçilir */
  alreadyUploaded?: boolean;
}

const createSchema = z.object({
  propertyId: z.uuid({ error: 'Geçersiz ilan.' }),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif'], {
    error: 'Bu dosya desteklenmeyen bir formatta. JPG, PNG, WEBP veya AVIF yükleyin.',
  }),
  size: z
    .number()
    .int()
    .positive({ error: 'Dosya boş görünüyor.' })
    .max(MEDIA_LIMITS.maxOriginalBytes, { error: 'Bu görselin boyutu çok yüksek (en fazla 50 MB).' }),
  replaceId: z.uuid().optional(),
});

async function loadProperty(ctx: OrgContext, propertyId: string) {
  const { data, error } = await ctx.supabase
    .from('properties')
    .select('id, organization_id, deleted_at, title')
    .eq('id', propertyId)
    .maybeSingle();
  assertNoDbError(error);
  // Organizasyon, istemciden gelen değere göre değil kullanıcının aktif üyeliğine göre doğrulanır
  if (!data || data.organization_id !== ctx.org.id) throw new NotFoundError('İlan bulunamadı veya erişim yetkiniz yok.');
  if (data.deleted_at) throw new ActionError('Çöp kutusundaki ilanın fotoğrafları değiştirilemez. Önce ilanı geri yükleyin.');
  return data;
}

async function loadMedia(ctx: OrgContext, mediaId: string) {
  if (!z.uuid().safeParse(mediaId).success) throw new NotFoundError('Fotoğraf bulunamadı.');
  const { data, error } = await ctx.supabase
    .from('media_assets')
    .select(`${ADMIN_MEDIA_FIELDS}, organization_id, original_path`)
    .eq('id', mediaId)
    .maybeSingle();
  assertNoDbError(error);
  if (!data || data.organization_id !== ctx.org.id) throw new NotFoundError('Fotoğraf bulunamadı veya erişim yetkiniz yok.');
  return data as AdminMedia & { organization_id: string; original_path: string | null };
}

/** İlan fotoğrafları ve içerik görselleri (blog kapağı) aynı işlemlerle yönetilir */
function invalidate(orgId: string) {
  updateTag(cacheTags.properties(orgId));
  updateTag(cacheTags.content(orgId));
}

/**
 * 1. adım: yükleme bileti. Kayıt "pending" olarak oluşturulur ve orijinal dosya
 * için kısa süreli (2 saat) imzalı yükleme adresi verilir. Dosya tarayıcıdan
 * doğrudan Supabase Storage'a gider (sunucu bant genişliği/limitleri aşılmaz).
 */
export async function createMediaUpload(raw: z.input<typeof createSchema>): Promise<ActionResult<UploadTicket>> {
  return runAction(async () => {
    const input = createSchema.parse(raw);
    const ctx = await requirePermission('media.manage');
    const property = await loadProperty(ctx, input.propertyId);

    let replacing = false;
    if (input.replaceId) {
      const target = await loadMedia(ctx, input.replaceId);
      if (target.property_id !== property.id) throw new NotFoundError('Değiştirilecek fotoğraf bu ilana ait değil.');
      // KI-45: yalnız hazır fotoğrafın değiştirilmesi sayıyı artırmaz; failed/pending hedef sınırı atlatamaz
      replacing = target.status === 'ready';
    }
    if (!replacing) {
      const { count, error } = await ctx.supabase
        .from('media_assets')
        .select('id', { count: 'exact', head: true })
        .eq('property_id', property.id)
        .in('status', ['pending', 'ready']);
      assertNoDbError(error);
      if ((count ?? 0) >= MEDIA_LIMITS.maxImagesPerProperty) {
        throw new ActionError(LIMIT_MESSAGE, 'limit');
      }
    }

    const { data: allowed, error: quotaError } = await ctx.supabase.rpc('media_upload_allowed', { p_org: ctx.org.id, p_bytes: input.size });
    assertNoDbError(quotaError);
    if (!allowed) {
      throw new ActionError('Depolama alanı kotanız doldu. Kullanılmayan fotoğrafları silin veya planınızı yükseltin.', 'quota');
    }

    const { data: last } = await readOrThrow(
      'Görseller',
      ctx.supabase
        .from('media_assets')
        .select('sort_order')
        .eq('property_id', property.id)
        .order('sort_order', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );

    const mediaId = randomUUID();
    const path = originalPath(ctx.org.id, property.id, mediaId);
    const { error: insertError } = await ctx.supabase.from('media_assets').insert({
      id: mediaId,
      organization_id: ctx.org.id,
      property_id: property.id,
      kind: 'property_photo',
      status: 'pending',
      original_path: path,
      mime_type: input.mimeType,
      byte_size: input.size,
      original_filename: normalizeFileName(input.fileName),
      created_by: ctx.user.id,
      sort_order: (last?.sort_order ?? -1) + 1,
    });
    assertNoDbError(insertError);

    // Oturum istemcisi: Storage RLS (organizations/{org}/...) ayrıca doğrulanır
    const { data: signed, error: signError } = await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).createSignedUploadUrl(path);
    if (signError || !signed) {
      await ctx.supabase.from('media_assets').delete().eq('id', mediaId);
      throw new ActionError('Yükleme başlatılamadı. Lütfen tekrar deneyin.', 'upload_init');
    }
    return { mediaId, bucket: MEDIA_BUCKETS.originals, path, token: signed.token, resumable: input.size > RESUMABLE_THRESHOLD };
  });
}

const contentSchema = createSchema.pick({ fileName: true, mimeType: true, size: true });

/** İçerik görseli (blog kapağı vb.) için yükleme bileti — ilana bağlı değildir */
export async function createContentMediaUpload(raw: z.input<typeof contentSchema>): Promise<ActionResult<UploadTicket>> {
  return runAction(async () => {
    const input = contentSchema.parse(raw);
    const ctx = await requirePermission('media.manage');
    const { data: allowed, error: quotaError } = await ctx.supabase.rpc('media_upload_allowed', { p_org: ctx.org.id, p_bytes: input.size });
    assertNoDbError(quotaError);
    if (!allowed) throw new ActionError('Depolama alanı kotanız doldu. Kullanılmayan görselleri silin veya planınızı yükseltin.', 'quota');
    const mediaId = randomUUID();
    const path = contentOriginalPath(ctx.org.id, mediaId);
    const { error } = await ctx.supabase.from('media_assets').insert({
      id: mediaId,
      organization_id: ctx.org.id,
      property_id: null,
      kind: 'post_cover',
      status: 'pending',
      original_path: path,
      mime_type: input.mimeType,
      byte_size: input.size,
      original_filename: normalizeFileName(input.fileName),
      created_by: ctx.user.id,
    });
    assertNoDbError(error);
    const { data: signed, error: signError } = await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).createSignedUploadUrl(path);
    if (signError || !signed) {
      await ctx.supabase.from('media_assets').delete().eq('id', mediaId);
      throw new ActionError('Yükleme başlatılamadı. Lütfen tekrar deneyin.', 'upload_init');
    }
    return { mediaId, bucket: MEDIA_BUCKETS.originals, path, token: signed.token, resumable: input.size > RESUMABLE_THRESHOLD };
  });
}

/** Orijinal nesne depoda var mı (oturum istemcisi; kurum klasörü RLS ile okunur) */
async function originalExists(ctx: OrgContext, path: string): Promise<boolean> {
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1);
  const { data, error } = await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).list(path.slice(0, slash), { search: name, limit: 10 });
  if (error) return false;
  return (data ?? []).some((f) => f.name === name && f.id !== null);
}

/** Süresi dolan / kesilen yükleme için aynı kayda yeni imzalı adres (tekrar dene) */
export async function renewMediaUpload(mediaId: string): Promise<ActionResult<UploadTicket>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, mediaId);
    if (media.status !== 'pending' || !media.original_path) throw new ActionError('Bu fotoğraf için yükleme beklenmiyor.');
    // KI-38: depodaki nesneler bir kez yazılır (bekleyen C). Orijinal zaten yüklendiyse yeniden yüklenmez, işlenir.
    if (await originalExists(ctx, media.original_path)) {
      return {
        mediaId,
        bucket: MEDIA_BUCKETS.originals,
        path: media.original_path,
        token: '',
        resumable: false,
        alreadyUploaded: true,
      };
    }
    const { data: signed, error } = await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).createSignedUploadUrl(media.original_path);
    if (error || !signed) throw new ActionError('Yükleme yeniden başlatılamadı. Lütfen tekrar deneyin.', 'upload_init');
    return {
      mediaId,
      bucket: MEDIA_BUCKETS.originals,
      path: media.original_path,
      token: signed.token,
      resumable: (media.byte_size ?? 0) > RESUMABLE_THRESHOLD,
    };
  });
}

type ProcessInput = AdminMedia & { original_path: string | null };

/**
 * ESKİ VERİTABANI yedek yolu (media_mark_failed yok): bugünkü doğrudan güncelleme.
 * Yalnız RPC "yok" (PGRST202) ise çalışır; sütun yetkileri (B) uygulanmış şemada çağrılmaz.
 */
async function legacyMarkFailed(ctx: OrgContext, mediaId: string, message: string) {
  await ctx.supabase.from('media_assets').update({ status: 'failed', error: message.slice(0, 300) }).eq('id', mediaId).neq('status', 'ready');
}

/** `ready` olmayan satırı başarısız yapar; `ready` satırda hiçbir şey yapmaz. Asla fırlatmaz. */
async function markFailed(ctx: OrgContext, media: { id: string; status: string }, message: string): Promise<boolean> {
  if (media.status === 'ready') return false;
  const { marked, error } = await markMediaFailed(ctx.supabase, media.id, message);
  if (!error) return marked;
  if (isMissingRpc(error, 'media_mark_failed')) {
    await legacyMarkFailed(ctx, media.id, message);
    return true;
  }
  console.error('[media] mark failed error', { mediaId: media.id, code: error.code });
  return false;
}

/** ESKİ VERİTABANI yedek yolu: bugünkü son güncelleme (status/boyut/taban yazımı). */
async function legacyFinalize(ctx: OrgContext, media: ProcessInput, publicBase: string, processed: ProcessedImage) {
  if (media.status === 'failed') await ctx.supabase.from('media_assets').update({ status: 'pending', error: null }).eq('id', media.id);
  const widths = processed.variants.map((v) => v.width);
  const { data: updated, error: updateError } = await ctx.supabase
    .from('media_assets')
    .update({
      status: 'ready',
      public_base: publicBase,
      variant_widths: widths,
      width: processed.width,
      height: processed.height,
      blur_data_url: processed.blurDataUrl,
      variants_byte_size: processed.variantsBytes,
      processed_at: new Date().toISOString(),
      error: null,
    })
    .eq('id', media.id)
    .select(ADMIN_MEDIA_FIELDS)
    .single();
  if (updateError || !updated) {
    await removeNewVariants(ctx, publicBase, widths);
    assertNoDbError(updateError);
    throw new ActionError('Fotoğraf kaydedilemedi. Lütfen tekrar deneyin.');
  }
  await removePreviousVariants(ctx, media.public_base, media.variant_widths ?? [], publicBase);
}

async function removeNewVariants(ctx: OrgContext, publicBase: string, widths: number[]) {
  const { error } = await ctx.supabase.storage.from(MEDIA_BUCKETS.public).remove(variantPaths(publicBase, widths));
  if (error) console.error('[media] new variants cleanup failed', { publicBase });
}

/** Önceki sürümün varyantları (en iyi çaba; RPC kuyruğu ve cron garanti eder) */
async function removePreviousVariants(ctx: OrgContext, previous: string | null, widths: number[], current: string) {
  if (!previous || previous === current || previous.startsWith('/')) return;
  const { error } = await ctx.supabase.storage.from(MEDIA_BUCKETS.public).remove(variantPaths(previous, widths));
  if (error) console.error('[media] previous variants cleanup failed', { previous });
}

async function readRow(ctx: OrgContext, id: string) {
  // Çağıranlar null sonucunu "bilinmiyor" sayar; işlenmiş fotoğraf okuma hatası yüzünden başarısız gösterilmez
  const { data, error } = await ctx.supabase.from('media_assets').select(ADMIN_MEDIA_FIELDS).eq('id', id).maybeSingle();
  if (error) console.error('[media] satır okunamadı', { code: error.code });
  return data as unknown as AdminMedia | null;
}

/**
 * KI-45: klasörde kalmış eski varyant tabanlarını işlemeden önce temizler (en iyi çaba). Depolama koruması satır başına
 * güncel taban dışında en çok bir eski taban kabul eder; önceki temizlikler kaçarsa fotoğraf günlük süpürmeye kadar
 * döndürülemezdi. Yalnız 15 dakikadan eski tabanlar silinir (eşzamanlı işlemenin yeni tabanına dokunulmaz).
 */
async function pruneStaleBases(ctx: OrgContext, media: ProcessInput) {
  if (!media.original_path) return;
  const folder = media.original_path.replace(/\/original$/, '');
  if (folder === media.original_path) return;
  try {
    await pruneStaleBasesIn(ctx.supabase.storage.from(MEDIA_BUCKETS.public) as unknown as PrunableBucket, folder, media.public_base, {
      ready: media.status === 'ready',
      now: Date.now(),
      onError: (base) => console.error('[media] stale base cleanup failed', { base }),
    });
  } catch {
    // En iyi çaba: temizlik işlemeyi asla durdurmaz (günlük süpürme yedektir)
    console.error('[media] stale base cleanup threw', { mediaId: media.id });
  }
}

/**
 * 2. adım: yükleme tamamlanınca orijinal dosya indirilir, GERÇEK türü doğrulanır
 * ve WebP varyantları üretilip herkese açık kovaya yazılır; satır `media_finalize` RPC'siyle
 * tek işlemde sonlandırılır. Hazır (`ready`) bir satır (döndürme) hiçbir hatada düşürülmez ve
 * orijinali silinmez; yalnız bu işlemde üretilen YENİ varyantlar temizlenir.
 */
async function processMedia(ctx: OrgContext, media: ProcessInput, rotate: Rotation = 0) {
  if (!media.original_path) throw new ActionError('Fotoğrafın orijinal dosyası bulunamadı.');
  const isReady = media.status === 'ready';

  const { data: blob, error: downloadError } = await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).download(media.original_path);
  if (downloadError || !blob) {
    // Geçici depolama/ağ hatası "yüklenmemiş" sayılmaz: nesne gerçekten yoksa (liste başarılı ve boş) kayıt başarısız işaretlenir;
    // liste okunamıyorsa ya da nesne duruyorsa kayıt olduğu gibi kalır ve aynı kayıtla yeniden denenebilir.
    const slash = media.original_path.lastIndexOf('/');
    const name = media.original_path.slice(slash + 1);
    const { data: listed, error: listError } = await ctx.supabase.storage
      .from(MEDIA_BUCKETS.originals)
      .list(media.original_path.slice(0, slash), { search: name, limit: 10 });
    if (listError || (listed ?? []).some((f) => f.name === name && f.id !== null)) {
      throw new ActionError('Fotoğraf şu an işlenemedi (depolama geçici olarak yanıt vermedi). Biraz sonra "Tekrar dene"ye basın.', 'processing');
    }
    await markFailed(ctx, media, 'Orijinal dosya depolamada bulunamadı; yükleme tamamlanmamış olabilir.');
    throw new ActionError('Dosya yüklemesi tamamlanmamış görünüyor. "Tekrar dene" ile yeniden yükleyin.', 'not_uploaded');
  }
  const input = Buffer.from(await blob.arrayBuffer());
  if (input.length > MEDIA_LIMITS.maxOriginalBytes) {
    if (!isReady) await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).remove([media.original_path]);
    await markFailed(ctx, media, 'Dosya 50 MB sınırını aşıyor.');
    throw new ActionError('Bu görselin boyutu çok yüksek (en fazla 50 MB).', 'too_large');
  }

  let processed: ProcessedImage;
  try {
    processed = await processImage(input, rotate);
  } catch (error) {
    if (error instanceof MediaValidationError) {
      if (!isReady) await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).remove([media.original_path]);
      await markFailed(ctx, media, error.message);
      throw new ActionError(error.message, error.code);
    }
    console.error('[media] processing failed', { mediaId: media.id });
    await markFailed(ctx, media, 'Görsel işlenemedi.');
    throw new ActionError('Görsel işlenirken bir sorun oluştu. Lütfen tekrar deneyin.', 'processing');
  }

  // Yeni yüklemede özgün dosyadan konum ve kişisel üst veri silinir. Hazır fotoğrafın (döndürme) özgün dosyasına dokunulmaz.
  // Başarısız satırın yükleme yuvası kapalıdır: temiz kopya sistem istemcisiyle yazılır (yol, yetkisi doğrulanmış satırdan gelir)
  if (!isReady) {
    const originals = (createServiceClient() ?? ctx.supabase).storage.from(MEDIA_BUCKETS.originals);
    const cleaned = await cleanStoredOriginal(originals, media.original_path, input, processed.mime);
    if (cleaned === 'unreadable') {
      const message = 'Fotoğraftaki konum bilgisi silinemedi. Fotoğrafı JPEG olarak kaydedip tekrar yükleyin.';
      if (!isReady) await ctx.supabase.storage.from(MEDIA_BUCKETS.originals).remove([media.original_path]);
      await markFailed(ctx, media, message);
      throw new ActionError(message, 'unsupported');
    }
    if (cleaned === 'kept') throw new ActionError('Fotoğraf şu an işlenemedi (depolama geçici olarak yanıt vermedi). Biraz sonra "Tekrar dene"ye basın.', 'processing');
    if (cleaned === 'lost') {
      await markFailed(ctx, media, 'Temizlenen özgün dosya depolamaya yazılamadı.');
      throw new ActionError('Dosya yüklemesi tamamlanmamış görünüyor. "Tekrar dene" ile yeniden yükleyin.', 'not_uploaded');
    }
  }

  await pruneStaleBases(ctx, media);
  const publicBase = newPublicBase(media.original_path, rotate);
  const uploads = await Promise.all(
    processed.variants.map(({ width, buffer }) =>
      ctx.supabase.storage.from(MEDIA_BUCKETS.public).upload(`${publicBase}/w${width}.webp`, buffer, {
        contentType: 'image/webp',
        // Yol her işlemede değiştiği için dosyalar değişmez → uzun süreli önbellek
        cacheControl: '31536000',
        upsert: false,
      }),
    ),
  );
  const widths = processed.variants.map((v) => v.width);
  if (uploads.some((u) => u.error)) {
    await removeNewVariants(ctx, publicBase, widths);
    await markFailed(ctx, media, 'Varyantlar depolamaya yazılamadı.');
    throw new ActionError('Fotoğraf kaydedilemedi. Lütfen tekrar deneyin.', 'storage');
  }

  const finalized = await finalizeMedia(ctx.supabase, {
    mediaId: media.id,
    expectedBase: media.public_base,
    publicBase,
    widths,
    width: processed.width,
    height: processed.height,
    blur: processed.blurDataUrl,
  });

  if (!finalized.error) {
    const prev = finalized.data;
    await removePreviousVariants(ctx, prev?.previous_base ?? null, prev?.previous_widths ?? [], publicBase);
  } else {
    const kind = classifyFinalizeError(finalized.error);
    // Belirsiz sonuç: yanıt kaybolmuş olabilir → satır yeniden okunur
    const reread = kind === 'unknown' ? await readRow(ctx, media.id) : null;
    const decision = decideAfterFinalizeError({
      kind,
      rowStatus: media.status,
      rowPublicBase: kind === 'unknown' ? (reread ? reread.public_base : undefined) : undefined,
      newBase: publicBase,
    });
    if (decision.useLegacy) {
      await legacyFinalize(ctx, media, publicBase, processed);
    } else if (decision.treatAsSuccess) {
      await removePreviousVariants(ctx, media.public_base, media.variant_widths ?? [], publicBase);
    } else {
      if (decision.removeNewVariants) await removeNewVariants(ctx, publicBase, widths);
      if (decision.markFailed) await markFailed(ctx, media, decision.failedReason === 'quota' ? 'quota: depolama kotası doldu.' : 'Fotoğraf sonlandırılamadı.');
      if (decision.throwCode === 'quota') throw new ActionError(mapDbError({ message: 'plan_limit_storage' }), 'quota');
      if (decision.throwCode === 'conflict') {
        const busy = finalized.error.message === 'media_busy';
        throw new ActionError(mapDbError({ message: busy ? 'media_busy' : 'media_conflict' }), busy ? 'busy' : 'conflict');
      }
      if (kind === 'structured') assertNoDbError(finalized.error);
      throw new ActionError('Fotoğraf kaydedilemedi. Lütfen tekrar deneyin.', 'finalize');
    }
  }

  // Önbellekler, yeniden okuma başarısız olsa bile bayat kalmasın
  invalidate(ctx.org.id);
  // Kapak ataması AFTER tetikleyicisiyle yapıldığından güncel satır yeniden okunur
  const fresh = await readRow(ctx, media.id);
  if (fresh) return fresh;
  return {
    ...media,
    status: 'ready',
    public_base: publicBase,
    variant_widths: widths,
    width: processed.width,
    height: processed.height,
    blur_data_url: processed.blurDataUrl,
    variants_byte_size: processed.variantsBytes,
    error: null,
    processed_at: new Date().toISOString(),
  } as AdminMedia;
}

type LoadedMedia = Awaited<ReturnType<typeof loadMedia>>;

/** Değiştirilecek kayıt: yoksa, başka ilana/kuruma aitse ya da kaydın kendisiyse null (değiştirme olmaz) */
async function loadReplaceTarget(ctx: OrgContext, media: LoadedMedia, replaceId: string | undefined): Promise<LoadedMedia | null> {
  if (!replaceId) return null;
  try {
    const target = await loadMedia(ctx, replaceId);
    return isValidReplaceTarget(media, target) ? target : null;
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** Sınırı aşan yüklemeyi atar: önce kayıt, sonra dosyalar (en iyi çaba; kalanları zamanlanmış temizlik alır) */
async function discardUpload(
  ctx: OrgContext,
  media: { id: string; original_path: string | null; public_base: string | null; variant_widths: number[] | null },
) {
  const { error } = await ctx.supabase.from('media_assets').delete().eq('id', media.id);
  if (error) console.error('[media] over-limit upload row removal failed', { mediaId: media.id, code: error.code });
  await removeMediaFiles(ctx.supabase, media);
}

/**
 * KI-45: değiştirme OLMAYAN her sonlandırmada ilan başına fotoğraf sınırı sunucuda yeniden denetlenir
 * (createMediaUpload `replaceId` ile sınırı atlar; değiştirme niyeti yüklemeye ayrı bir sütunla bağlanamıyor).
 * Aşılıyorsa yükleme atılır ve `limit` hatası döner. Sayım atomik değildir (bkz. photo-limit.ts).
 */
async function enforcePhotoLimit(
  ctx: OrgContext,
  media: { id: string; property_id: string | null; original_path: string | null; public_base: string | null; variant_widths: number[] | null },
) {
  if (!media.property_id) return;
  const { count, error } = await countOtherReadyPhotos(ctx.supabase, media.property_id, media.id);
  assertNoDbError(error);
  if (!photoLimitReached(count, MEDIA_LIMITS.maxImagesPerProperty)) return;
  await discardUpload(ctx, media);
  throw new ActionError(LIMIT_MESSAGE, 'limit');
}

export async function finalizeMediaUpload(input: { mediaId: string; replaceId?: string }): Promise<ActionResult<AdminMedia>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, input.mediaId);
    if (media.status === 'ready') return media;

    // Değiştirme yoksa sınır, işlemeden ÖNCE denetlenir (gereksiz varyant üretimi yok)
    const old = await loadReplaceTarget(ctx, media, input.replaceId);
    if (!old) await enforcePhotoLimit(ctx, media);

    let result = await processMedia(ctx, media);

    // "Fotoğrafı değiştir": yeni dosya eskisinin sırasını, kapak durumunu ve açıklamasını devralır
    if (old) {
      const { data: deleted, error: deleteError } = await ctx.supabase.from('media_assets').delete().eq('id', old.id).select('id');
      assertNoDbError(deleteError);
      if (!deleted?.length) {
        // Eski kayıt bu arada başka bir istekle silinmiş/değiştirilmiş: değiştirme gerçekleşmedi → sınır yeniden denetlenir
        await enforcePhotoLimit(ctx, { ...result, property_id: media.property_id, original_path: media.original_path });
      } else {
        await removeMediaFiles(ctx.supabase, old);
        const { data: moved, error: moveError } = await ctx.supabase
          .from('media_assets')
          .update({ sort_order: old.sort_order, alt_text: old.alt_text })
          .eq('id', media.id)
          .select(ADMIN_MEDIA_FIELDS)
          .single();
        assertNoDbError(moveError);
        if (old.is_cover) await ctx.supabase.rpc('set_property_cover', { p_media_id: media.id });
        result = { ...(moved as unknown as AdminMedia), is_cover: old.is_cover || result.is_cover };
      }
    }
    invalidate(ctx.org.id);
    return result;
  });
}

/** Başarısız işlemeyi (dosya yüklüyse) yeniden dener */
export async function retryMediaProcessing(mediaId: string): Promise<ActionResult<AdminMedia>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, mediaId);
    if (media.status === 'ready') return media;
    // KI-45: yeniden işleme hiçbir kaydı değiştirmez → sınır burada da denetlenir
    await enforcePhotoLimit(ctx, media);
    // Durum sıfırlaması yok: media_finalize failed satırı kabul eder (eski şemada yedek yol sıfırlar)
    const result = await processMedia(ctx, media, rotationOf(media.public_base));
    invalidate(ctx.org.id);
    return result;
  });
}

/** Yüklemeyi iptal eder: bekleyen kayıt ve (varsa) yarım dosya silinir */
export async function cancelMediaUpload(mediaId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, mediaId);
    if (media.status === 'ready') throw new ActionError('Tamamlanmış yükleme iptal edilemez; fotoğrafı silebilirsiniz.');
    await removeMediaFiles(ctx.supabase, media);
    const { error } = await ctx.supabase.from('media_assets').delete().eq('id', media.id);
    assertNoDbError(error);
    return null;
  });
}

/**
 * Fotoğrafı siler. Önce kayıt silinir (ilan sayfasından anında kalkar), sonra
 * dosyalar. Dosya silme başarısız olursa yollar denetim kaydında kalır ve
 * zamanlanmış temizlik tarafından yeniden denenir.
 */
export async function deleteMedia(mediaId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, mediaId);
    const { error } = await ctx.supabase.from('media_assets').delete().eq('id', media.id);
    assertNoDbError(error);
    const removed = await removeMediaFiles(ctx.supabase, media);
    if (!removed.ok) console.warn('[media] file removal deferred to cleanup', { mediaId: media.id });
    invalidate(ctx.org.id);
    return null;
  }, 'Fotoğraf silindi.');
}

export async function rotateMedia(mediaId: string, direction: 'left' | 'right'): Promise<ActionResult<AdminMedia>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, mediaId);
    if (media.status !== 'ready') throw new ActionError('Yalnızca hazır fotoğraflar döndürülebilir.');
    if (!media.original_path) throw new ActionError('Bu fotoğrafın orijinali olmadığı için döndürülemiyor.');
    // Orijinal dosyaya dokunulmaz; varyantlar orijinalden yeni açıyla yeniden üretilir (kalite kaybı yok)
    const next = ((rotationOf(media.public_base) + (direction === 'right' ? 90 : 270)) % 360) as Rotation;
    const result = await processMedia(ctx, media, next);
    invalidate(ctx.org.id);
    return result;
  });
}

const altSchema = z.string().trim().max(200, { error: 'Açıklama en fazla 200 karakter olabilir.' });

export async function updateMediaAlt(mediaId: string, altText: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    const media = await loadMedia(ctx, mediaId);
    const value = altSchema.parse(altText).replace(/[<>]/g, '');
    const { error } = await ctx.supabase.from('media_assets').update({ alt_text: value || null }).eq('id', media.id);
    assertNoDbError(error);
    invalidate(ctx.org.id);
    return null;
  }, 'Açıklama kaydedildi.');
}

export async function setMediaCover(mediaId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    await loadMedia(ctx, mediaId);
    const { error } = await ctx.supabase.rpc('set_property_cover', { p_media_id: mediaId });
    assertNoDbError(error);
    invalidate(ctx.org.id);
    return null;
  }, 'Kapak fotoğrafı güncellendi.');
}

export async function reorderMedia(propertyId: string, ids: string[]): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('media.manage');
    await loadProperty(ctx, propertyId);
    const parsed = z.array(z.uuid()).max(MEDIA_LIMITS.maxImagesPerProperty).parse(ids);
    const { error } = await ctx.supabase.rpc('reorder_property_media', { p_property_id: propertyId, p_ids: parsed });
    assertNoDbError(error);
    invalidate(ctx.org.id);
    return null;
  });
}

/** İlanın fotoğrafları (yönetim paneli; tüm durumlar) */
export async function listPropertyMedia(propertyId: string): Promise<ActionResult<AdminMedia[]>> {
  return runAction(async () => {
    const ctx = await requirePermission('properties.read');
    if (!z.uuid().safeParse(propertyId).success) throw new NotFoundError();
    const { data, error } = await ctx.supabase
      .from('media_assets')
      .select(ADMIN_MEDIA_FIELDS)
      .eq('property_id', propertyId)
      .eq('organization_id', ctx.org.id)
      .order('sort_order')
      .order('created_at');
    assertNoDbError(error);
    return (data ?? []) as unknown as AdminMedia[];
  });
}
