/**
 * S-14: medya bakım cron'unun (src/app/api/cron/media-cleanup/route.ts) sonuç değerlendirmesi (saf; birim testinde içe aktarılır).
 * Herhangi bir adım hata verdiyse çalışma başarısızdır (yanıt 500); adımlar yine de sırayla çalışır ve loglanır.
 * Hata SAYILMAYANLAR: süre bütçesinin dolması (iş sonraki çalışmaya kalır), şema eksikliği nedeniyle atlanan adım (RPC yok),
 * kapatma anahtarı ve elle incelenmek üzere bırakılan güvensiz öğeler — bunlar her gün kırmızı alarm üretmesin diye.
 */
export interface CleanupRunSummary {
  /** Dosyası ya da satırı silinemeyen eski yüklemeler */
  staleFailed: number;
  queue: { skipped?: boolean; failed: number; doneFailed: number; error?: string };
  auditPurgeError: boolean;
  presentationsPurgeError: boolean;
  stray: { skipped?: boolean; failed: number; error?: 'stray_list_timeout' | 'stray_list_failed' };
}

export type CleanupFailure =
  | 'stale_media_cleanup_failed'
  | 'queue_claim_failed'
  | 'queue_remove_failed'
  | 'queue_done_failed'
  | 'audit_purge_failed'
  | 'presentations_purge_failed'
  | 'stray_list_failed'
  | 'stray_list_timeout'
  | 'stray_remove_failed';

export function cleanupFailures(run: CleanupRunSummary): CleanupFailure[] {
  const out: CleanupFailure[] = [];
  if (run.staleFailed > 0) out.push('stale_media_cleanup_failed');
  if (run.queue.error) out.push('queue_claim_failed');
  if (run.queue.failed > 0) out.push('queue_remove_failed');
  if (run.queue.doneFailed > 0) out.push('queue_done_failed');
  if (run.auditPurgeError) out.push('audit_purge_failed');
  if (run.presentationsPurgeError) out.push('presentations_purge_failed');
  if (run.stray.error) out.push(run.stray.error);
  if (run.stray.failed > 0) out.push('stray_remove_failed');
  return out;
}
