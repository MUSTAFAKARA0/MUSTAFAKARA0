import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createPublicClient, createServiceClient, type DB } from '@/lib/supabase/server';
import { previewOrgId } from '@/site-config/preview-request';

/**
 * Ofis sitesinin içeriğini (ilan, yazı, sayfa, bölge) okuyan istemci. Ziyaretçi sayfaları önbellekli anonim istemciyle okur.
 * İmzalı site önizlemesi ve paneldeki tasarım önizlemesi, site henüz yayında değilken de çalışır: ilki sunucu istemcisiyle,
 * ikincisi kullanıcının oturumuyla ve önbelleksiz okur. Bu iki okumada RLS'in herkese açık süzgeçleri uygulanmadığı için
 * sorgular ofis, durum, silinme ve fotoğraf koşullarını kendileri yazar; `privileged` yalnız ek koşul gereken yerde kullanılır.
 */
export interface SiteReader {
  db: DB;
  privileged: boolean;
}

const session = new AsyncLocalStorage<{ orgId: string; db: DB }>();

/** Yetkisi doğrulanmış panel önizlemesi: `load` içindeki okumalar bu ofis için oturum istemcisiyle yapılır */
export function withSessionReader<T>(orgId: string, db: DB, load: () => Promise<T>): Promise<T> {
  return session.run({ orgId, db }, load);
}

export async function siteReader(orgId: string, tags: string[], revalidateSeconds = 300): Promise<SiteReader> {
  const own = session.getStore();
  if (own?.orgId === orgId) return { db: own.db, privileged: true };
  if ((await previewOrgId()) === orgId) {
    const service = createServiceClient();
    if (service) return { db: service, privileged: true };
  }
  return { db: createPublicClient(tags, revalidateSeconds), privileged: false };
}
