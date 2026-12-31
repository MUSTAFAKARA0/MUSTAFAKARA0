import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { cacheTags } from '@/lib/cache-tags';
import { isSameOrigin } from '@/lib/same-origin';
import { createFixedWindowLimiter } from '@/modules/monitoring/client-error-guard';
import { listingImportTemplate, planListingImport, writeListingImport } from '@/modules/properties/listing-import';
import { IMPORT_MAX_BYTES, type ImportResponse } from '@/modules/properties/listing-import-view';
import { ActionError, toActionFailure } from '@/platform/actions';
import { logSecurityEvent } from '@/platform/audit';
import { getOrgContext, type OrgContext } from '@/platform/auth/session';

export const runtime = 'nodejs';
export const maxDuration = 60;

const json = (body: ImportResponse, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const TOO_BIG = `Dosya çok büyük (en fazla ${IMPORT_MAX_BYTES >> 20} MB).`;
/** Dosya açmak işlemci ister: kişi başına dakikada 30 (sunucu örneği başına) */
const limited = createFixedWindowLimiter({ max: 30, windowMs: 60_000, maxKeys: 5000 });

async function allowed(ctx: OrgContext): Promise<boolean> {
  if (ctx.can('properties.create')) return true;
  await logSecurityEvent({ orgId: ctx.org.id, action: 'auth.forbidden', actorId: ctx.user.id, metadata: { permission: 'properties.create', area: 'listing_import' } });
  return false;
}

/** Boş şablon (CSV) */
export async function GET() {
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  if (!(await allowed(ctx))) return new Response('Forbidden', { status: 403 });
  return new Response(listingImportTemplate(ctx.siteOnly), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="ilan-sablonu.csv"',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * Excel / CSV'den ilan alma. `onay` alanı yoksa yalnız önizleme döner ve hiçbir şey yazılmaz. Onayda dosya YENİDEN okunup denetlenir;
 * tarayıcıdan gelen önizleme verisi kullanılmaz (yalnız `onay` damgası, görülen sonuçla aynı mı diye karşılaştırılır). Dosya saklanmaz;
 * işlem kaydına dosya adı ve içeriği yazılmaz. "Yalnız site ve ilan" kipinde açıktır (açık adres hücresi hatadır).
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: 'Geçersiz istek kaynağı.' }, 403);
  const ctx = await getOrgContext();
  if (!ctx) return json({ ok: false, error: 'Oturumunuzun süresi dolmuş. Lütfen tekrar giriş yapın.' }, 401);
  if (!(await allowed(ctx))) return json({ ok: false, error: 'Bu işlem için yetkiniz yok.' }, 403);
  if (limited(ctx.user.id)) return json({ ok: false, error: 'Kısa sürede çok fazla deneme yapıldı. Bir dakika sonra yeniden deneyin.' }, 429);
  if (Number(request.headers.get('content-length')) > IMPORT_MAX_BYTES + 64_000) return json({ ok: false, error: TOO_BIG }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: 'Dosya okunamadı. Lütfen tekrar deneyin.' }, 400);
  }
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return json({ ok: false, error: 'Dosya seçilmedi ya da boş.' }, 400);
  if (file.size > IMPORT_MAX_BYTES) return json({ ok: false, error: TOO_BIG }, 413);

  try {
    const { preview, records } = await planListingImport(ctx, Buffer.from(await file.arrayBuffer()), { skipNeighborhood: form.get('mahallesiz') === '1' });
    const stamp = form.get('onay');
    if (stamp === null) return json({ ok: true, preview });
    if (stamp !== preview.stamp) return json({ ok: false, error: 'Önizlemeden sonra kayıtlar değişti; hiçbir ilan eklenmedi. Yeni sonuçlara bakıp yeniden onaylayın.', preview }, 409);
    if (preview.blocked.length) return json({ ok: false, error: preview.blocked.join(' '), preview }, 409);
    if (preview.counts.hata && form.get('hatalilari-atla') !== '1') {
      return json({ ok: false, error: `${preview.counts.hata} hatalı satır var; hiçbir ilan eklenmedi. Dosyayı düzeltin ya da hatalı satırları atlamayı seçin.`, preview }, 409);
    }
    if (!records.length) return json({ ok: false, error: 'Eklenecek yeni ilan yok.', preview }, 409);
    const result = await writeListingImport(ctx, records);
    revalidateTag(cacheTags.properties(ctx.org.id), 'max');
    await logSecurityEvent({ orgId: ctx.org.id, action: 'property.imported', actorId: ctx.user.id, targetType: 'property', metadata: { added: result.added, format: preview.format } });
    return json({ ok: true, ...result }, 201);
  } catch (error) {
    return json({ ok: false, error: toActionFailure(error).error }, error instanceof ActionError ? 400 : 500);
  }
}
