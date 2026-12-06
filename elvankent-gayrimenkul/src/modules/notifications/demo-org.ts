import 'server-only';
import { createServiceClient } from '@/lib/supabase/server';

/**
 * Ofis demo mu (org.demo hakkı)? FM uygulanmamış veritabanında (PGRST202) demo ofis yoktur → false.
 * Başka her hata: TRUE (fail-closed) — alıcılar yalnız ayrılmış test alan adlarına süzülür. Gerçek ofis bildirimi yalnız
 * veritabanı kesintisinde etkilenir (o anda talep kaydı da yazılamaz); talep panelde görünür kalır.
 */
export async function isDemoOrg(orgId: string): Promise<boolean> {
  const db = createServiceClient();
  if (!db) return false;
  const { data, error } = await db.rpc('org_has_feature_core', { p_org: orgId, p_key: 'org.demo' });
  if (error) {
    if (error.code === 'PGRST202') return false;
    console.error('org.demo denetimi başarısız; alıcılar test alan adlarına süzüldü', { code: error.code ?? 'yok', org: orgId });
    return true;
  }
  return data === true;
}
