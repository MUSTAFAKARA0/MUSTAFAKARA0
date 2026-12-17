import type { Json } from '@/types/supabase';

export interface SecurityEvent {
  orgId: string | null;
  action: `${string}.${string}`;
  actorId?: string | null;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  /** ŞİFRE, TOKEN, OTURUM BİLGİSİ gibi hassas veriler buraya YAZILMAZ. */
  metadata?: Record<string, Json>;
  ipHash?: string | null;
}

/** log_security_event RPC'sini çağırabilen en dar istemci biçimi (testlerde sahtesiyle değiştirilir) */
export interface AuditRpcClient {
  rpc(name: 'log_security_event', args: Record<string, unknown>): PromiseLike<{ error: { code?: string | null } | null }>;
}

/**
 * Güvenlik olayını yazar; kaydın gerçekten yazılıp yazılmadığını döndürür (hiçbir zaman fırlatmaz).
 * Saf modül (sunucuya özgü bağımlılık yok) → birim testlerinde doğrudan içe aktarılır. Yalnız hata kodu loglanır:
 * hata iletisi kişisel veri içerebilir.
 */
export async function writeSecurityEvent(service: AuditRpcClient, event: SecurityEvent): Promise<boolean> {
  // Tüm parametreler (boş olanlar null olarak) gönderilmelidir; aksi halde
  // PostgREST fonksiyonu imzasıyla eşleştiremez (PGRST202).
  const nullable = (v: string | null | undefined) => v ?? null;
  try {
    const { error } = await service.rpc('log_security_event', {
      p_org: nullable(event.orgId),
      p_action: event.action,
      p_actor: nullable(event.actorId),
      p_target_type: nullable(event.targetType),
      p_target_id: nullable(event.targetId),
      p_target_label: nullable(event.targetLabel),
      p_metadata: (event.metadata ?? {}) as Json,
      p_ip_hash: nullable(event.ipHash),
    });
    if (error) {
      console.warn('[audit] log_security_event failed', error.code);
      return false;
    }
    return true;
  } catch {
    console.warn('[audit] log_security_event failed', 'exception');
    return false;
  }
}
