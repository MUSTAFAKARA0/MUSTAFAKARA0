import 'server-only';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { readOrThrow } from '@/lib/supabase/read';
import type { SessionUser } from '@/platform/auth/session';

/**
 * Tasarım ailesi yetkileri (20261004000001_design_family_access migration'ı). Yalnızca kimlikler
 * okunur; ailelerin tanımı (katalog) Site Factory'dedir. Migration henüz uygulanmamış bir
 * veritabanında `available: false` döner ve arayüz özelliği kapalı gösterir (hata vermez). Başka okuma hatası fırlatılır:
 * boş liste "izin yok" sanılır ve kaydedilirse var olan izinleri silerdi.
 */
type Db = SessionUser['supabase'];

function missingSchema(error: { code?: string } | null): boolean {
  return ['PGRST202', 'PGRST205', '42883', '42P01'].includes(error?.code ?? '');
}

/** Global olarak kapatılmış aileler (satır yok = açık) */
export async function disabledFamilies(db: Db): Promise<{ available: boolean; disabled: Set<string> }> {
  const { data, error } = await readOrThrow('Tasarım aileleri', db.from('design_family_settings').select('family_id, enabled'), { pendingSchema: true });
  if (error) return { available: false, disabled: new Set() };
  return { available: true, disabled: new Set((data ?? []).filter((r) => !r.enabled).map((r) => r.family_id)) };
}

/** Aile → yayındaki yapılandırması o aileyi kullanan site sayısı (yalnız süper yönetici: RLS bütün siteleri gösterir) */
export async function familyUsage(db: Db): Promise<Map<string, number>> {
  const { data } = await readOrThrow('Site ayarları', fetchAll((from, to) => db.from('site_configs').select('published').order('organization_id').range(from, to)));
  const usedBy = new Map<string, number>();
  for (const c of data) {
    const fam = (c.published as { style?: { origin?: { family?: string } } } | null)?.style?.origin?.family;
    if (fam) usedBy.set(fam, (usedBy.get(fam) ?? 0) + 1);
  }
  return usedBy;
}

/** Kiracıya izin verilmiş aileler (global kapatılanlar dahil — KARAY ekranı için) */
export async function grantedFamilies(db: Db, orgId: string): Promise<{ available: boolean; granted: string[] }> {
  const { data, error } = await readOrThrow('Tasarım izinleri', db.from('organization_design_families').select('family_id').eq('organization_id', orgId), { pendingSchema: true });
  if (error) return { available: false, granted: [] };
  return { available: true, granted: (data ?? []).map((r) => r.family_id).sort() };
}

/** Kiracının SEÇEBİLECEĞİ aileler: izinli ∩ global açık (veritabanı fonksiyonu; üyelik orada doğrulanır) */
export async function selectableFamilies(db: Db, orgId: string): Promise<{ available: boolean; families: string[] }> {
  const { data, error } = await readOrThrow('Tasarım izinleri', db.rpc('org_design_family_access', { p_org: orgId }), { pendingSchema: true });
  if (error) return { available: false, families: [] };
  return { available: true, families: (data ?? []).map((r) => r.family_id) };
}

export { missingSchema as isMissingDesignAccessSchema };
