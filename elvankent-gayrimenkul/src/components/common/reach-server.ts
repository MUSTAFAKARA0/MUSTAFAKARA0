import { reportClientError } from '@/modules/monitoring/client';
import type { ActionResult } from '@/platform/actions';

/** Yazan işlem: istek sunucuya ulaşmış da olabilir; "kaydedilmedi" ya da "tekrar deneyin" denmez (çift işlem olmasın) */
export const OUTCOME_UNKNOWN = 'Bağlantı kurulamadı; işlem yapılmış olabilir. Sayfayı yenileyip durumu kontrol edin.';
/** Yinelenmesi zararsız işlem (önizleme bağlantısı, çıkış) */
export const TRY_AGAIN = 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.';

/**
 * Sunucu işlemini çağırır; yanıt gelmezse istisna yerine ekranda gösterilecek sonucu döndürür. Böylece çağıran, sunucunun
 * reddettiği işlemle aynı yoldan uyarı gösterir ve düğmesini yeniden açar. Next'in yönlendirmesi olduğu gibi geçer; ağ
 * kesintisi dışındaki hatalar ayrıca izlemeye bildirilir.
 */
export async function reachServer<T>(call: () => Promise<ActionResult<T>>, message: string = OUTCOME_UNKNOWN): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    const digest = error && typeof error === 'object' && 'digest' in error ? String(error.digest) : '';
    if (digest.startsWith('NEXT_')) throw error;
    if (!(error instanceof TypeError)) reportClientError(error, 'promise');
    return { ok: false, error: message, code: 'network' };
  }
}
