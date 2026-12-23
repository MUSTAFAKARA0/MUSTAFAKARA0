import 'server-only';
import { fetchAll } from '@/lib/supabase/fetch-all';
import type { SessionUser } from '@/platform/auth/session';

/**
 * Süresiz aktif abonelikler (konsol uyarısı; ST). Tanım veritabanıyla (org_entitlement_core: active_open_ended) aynıdır:
 * durum Aktif, dönem sonu yok, iptal bildirimi yok. Ofis durumundan (aktif / askıda / iptal) bağımsızdır: askıdaki ofis yeniden
 * açılırsa süresiz tam hakla döner. Küme platform_open_ended_orgs() ile okunur (yalnız süper yönetici; veri değişmez).
 * Fonksiyon yoksa (bekleyen migration ST uygulanmamış) ya da okunamazsa null: çağıran platform_organizations satırlarına
 * (iptal bildirimini içermez) geri düşer.
 */
export async function listOpenEndedOrgIds(session: SessionUser, orgId?: string): Promise<Set<string> | null> {
  // Tek değer döndüren fonksiyonda sıra istenemez; sonuç küme olduğundan yinelenen kimlik etkisizdir
  const { data, error } = await fetchAll((from, to) => session.supabase.rpc('platform_open_ended_orgs').range(from, to));
  if (error) {
    if (error.code !== 'PGRST202') console.error('süresiz abonelik listesi okunamadı', { code: error.code ?? 'yok' });
    return null;
  }
  const ids = new Set(data as string[]);
  if (orgId) return ids.has(orgId) ? new Set([orgId]) : new Set();
  return ids;
}
