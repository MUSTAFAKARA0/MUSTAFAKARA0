import type { DB } from '@/lib/supabase/server';

/**
 * Adresi değişen içerik için kalıcı yönlendirme. Zincirler düzleştirilir; yeni adrese işaret eden eski bir yönlendirme varsa
 * kaldırılır. Adımlar birbirini durdurmaz; biri başarısızsa false döner: eski bağlantı çalışmayabilir.
 */
export async function moveRedirect(db: DB, orgId: string, fromPath: string, toPath: string): Promise<boolean> {
  const steps = [
    () => db.from('redirects').delete().eq('organization_id', orgId).eq('from_path', toPath),
    () => db.from('redirects').update({ to_path: toPath }).eq('organization_id', orgId).eq('to_path', fromPath),
    () => db.from('redirects').upsert({ organization_id: orgId, from_path: fromPath, to_path: toPath, status_code: 308 }, { onConflict: 'organization_id,from_path' }),
  ];
  let moved = true;
  for (const step of steps) {
    const { error } = await step();
    if (error) {
      console.error('[content] yönlendirme yazılamadı', { code: error.code });
      moved = false;
    }
  }
  return moved;
}
