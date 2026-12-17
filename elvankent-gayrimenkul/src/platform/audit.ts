import 'server-only';
import { createServiceClient } from '@/lib/supabase/server';
import { writeSecurityEvent, type AuditRpcClient, type SecurityEvent } from '@/platform/audit-write';

export type { SecurityEvent } from '@/platform/audit-write';

/**
 * Güvenlik olayını denetim kaydına yazar (oturum açma, yetkisiz erişim,
 * dışa aktarma...). Kayıt başarısız olursa kullanıcı işlemi etkilenmez.
 * Hassas yönetici işlemleri (başka bir üyenin şifresini / doğrulamasını sıfırlama) logSecurityEventStrict kullanır.
 */
export async function logSecurityEvent(event: SecurityEvent): Promise<void> {
  const service = createServiceClient();
  if (!service) return;
  await writeSecurityEvent(service as unknown as AuditRpcClient, event);
}

/**
 * S-7: hassas işlemler için sıkı yol. Kayıt yazılamazsa (servis istemcisi yok, RPC ya da ağ hatası) false döner;
 * çağıran geri alınamaz adımı YAPMAZ ya da hatayı bildirir. Fırlatmaz.
 */
export async function logSecurityEventStrict(event: SecurityEvent): Promise<boolean> {
  const service = createServiceClient();
  if (!service) {
    console.error('[audit] strict audit unavailable: service client missing', event.action);
    return false;
  }
  return writeSecurityEvent(service as unknown as AuditRpcClient, event);
}
