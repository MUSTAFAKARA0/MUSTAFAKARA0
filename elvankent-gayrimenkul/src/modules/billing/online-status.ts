import 'server-only';
/**
 * P6-2 · Çevrimiçi ödeme durumu (yalnız okuma, sunucuda). İki kilit: yapılandırılmış gerçek (manual dışı) sürücü VE
 * platform_settings.accept_online_payments. Sürücü manual iken veritabanına hiç gidilmez. Bayrak yalnız süper yöneticiye
 * okunur olduğundan ofis tarafında service_role ile TEK sütun okunur; okunamazsa kapalı sayılır (webhook-server ile aynı kural).
 * Bu modül bayrağı DEĞİŞTİRMEZ.
 */
import { createServiceClient } from '@/lib/supabase/server';
import { MANUAL_PROVIDER_ID } from '@/modules/billing/provider/manual';
import { onlinePaymentsOpen, selectPaymentProvider, type ProviderSelection } from '@/modules/billing/provider/registry';

export async function readOnlinePaymentsFlag(): Promise<boolean | null> {
  const service = createServiceClient();
  if (!service) return null;
  const { data, error } = await service.from('platform_settings').select('accept_online_payments').eq('id', true).maybeSingle();
  if (error || !data) return null;
  return data.accept_online_payments === true;
}

export async function onlinePaymentStatus(): Promise<{ selection: ProviderSelection; online: boolean }> {
  const selection = await selectPaymentProvider(process.env);
  if (selection.provider.id === MANUAL_PROVIDER_ID) return { selection, online: false };
  return { selection, online: onlinePaymentsOpen(selection, await readOnlinePaymentsFlag()) };
}
