/**
 * Platform işleminde audit_logs satırında "KARAYS" yazar; gerçek yapan audit_platform_actors tablosundadır
 * (supabase/pending/20270619000001_payment_refund.sql). Geçiş uygulanmışsa satırın gerçekten kapandığı da burada denetlenir.
 */
import assert from 'node:assert/strict';

/** Gerçek yapanın kimliği. `id`: audit_logs satır numarası; `row`: aynı satırın { actor_id } değeri */
export async function platformActor(service, id, row) {
  const r = await service.from('audit_platform_actors').select('actor_id').eq('audit_id', id).maybeSingle();
  if (r.error?.code === 'PGRST205') {
    if (process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
    return row.actor_id;
  }
  assert.ifError(r.error);
  assert.ok(r.data, 'platform işlemi: gerçek yapan ayrı tabloda');
  assert.equal(row.actor_id, null, 'ofisin okuduğu satırda kimlik yok');
  return r.data.actor_id;
}
