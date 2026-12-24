import 'server-only';
import { z } from 'zod';
import '@/lib/zod-tr';
import { slugify } from '@/lib/slug';
import { stripHtmlTags } from '@/lib/utils';
import { ActionError, assertNoDbError, NotFoundError } from '@/platform/actions';
import type { OrgContext } from '@/platform/auth/session';

/**
 * "Mahallem listede yok" bildirimi. Yalnız ofisin kendi bildirim kaydına yazar; ortak mahalle listesine hiçbir koşulda ekleme
 * yapmaz. Tablo bekleyen geçiştedir: yoksa bildirim kapalıdır, ilan yine mahallesiz kaydedilir.
 */
const TABLE = 'missing_neighborhood_reports';
type Ctx = Pick<OrgContext, 'supabase' | 'org' | 'user'>;

const tableMissing = (error: { code?: string; message?: string }) =>
  (error.code === '42P01' || error.code === 'PGRST205') && Boolean(error.message?.includes(TABLE));

export const missingNeighborhoodSchema = z.object({
  propertyId: z.uuid(),
  districtId: z.number().int().positive(),
  name: z
    .string()
    .transform((v) => stripHtmlTags(v).replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(2, { error: 'Mahalle adını yazın (en az 2 harf).' })
        .max(80, { error: 'Mahalle adı en fazla 80 karakter olabilir.' })
        .refine((v) => slugify(v).length > 1, { error: 'Mahalle adını yazın (en az 2 harf).' }),
    ),
});
export type MissingNeighborhoodInput = z.input<typeof missingNeighborhoodSchema>;

/** Bildirim alınabiliyor mu? Tablo yokluğu dışındaki hata iz bırakır; ilan formu her durumda açılır */
export async function missingReportsAvailable(ctx: Ctx): Promise<boolean> {
  const { error } = await ctx.supabase.from(TABLE).select('id').eq('organization_id', ctx.org.id).limit(1);
  if (error && !tableMissing(error)) console.warn(JSON.stringify({ event: 'missing_neighborhood_check_failed', code: error.code }));
  return !error;
}

export async function saveMissingNeighborhood(ctx: Ctx, input: MissingNeighborhoodInput): Promise<{ name: string }> {
  const d = missingNeighborhoodSchema.parse(input);
  const { data: property, error: propertyError } = await ctx.supabase
    .from('properties')
    .select('id')
    .eq('id', d.propertyId)
    .eq('organization_id', ctx.org.id)
    .maybeSingle();
  assertNoDbError(propertyError);
  if (!property) throw new NotFoundError('İlan bulunamadı veya erişim yetkiniz yok.');
  const { error } = await ctx.supabase.from(TABLE).insert({
    organization_id: ctx.org.id,
    district_id: d.districtId,
    name: d.name,
    slug: slugify(d.name, 80),
    property_id: d.propertyId,
    created_by: ctx.user.id,
  });
  if (error && tableMissing(error)) throw new ActionError('Bildirim şu anda alınamıyor. İlanı mahallesiz kaydedebilirsiniz.', 'report_unavailable');
  // Aynı ofis aynı mahalleyi daha önce bildirmiş: ikinci kayıt gerekmez
  if (error?.code !== '23505') assertNoDbError(error);
  return { name: d.name };
}
