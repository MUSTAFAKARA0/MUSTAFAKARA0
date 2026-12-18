/**
 * P6-2 · Ofis fatura bilgisinin yazılması (B-4). Kayıt yoksa ekler; aynı kurum için eşzamanlı iki ilk kayıtta ikincisi
 * birincil anahtar çakışması (23505) alır: bu durumda kullanıcıya hata göstermek yerine BİR KEZ güncellemeyle yeniden
 * denenir (son yazan kazanır; aynı billing.manage yetkisi ve RLS kuralı geçerlidir). Başka hata aynen döner.
 */

export type BillingProfileDbResult = { error: { code?: string; message?: string } | null };

export interface BillingProfileWriter {
  insert: () => PromiseLike<BillingProfileDbResult>;
  update: () => PromiseLike<BillingProfileDbResult>;
}

export async function writeBillingProfile(exists: boolean, table: BillingProfileWriter): Promise<BillingProfileDbResult> {
  if (exists) return await table.update();
  const inserted = await table.insert();
  if (inserted.error?.code === '23505') return await table.update();
  return inserted;
}
