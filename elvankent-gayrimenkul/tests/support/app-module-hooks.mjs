/**
 * Güvenlik testlerinin uygulama sunucu modülünü (ör. src/modules/crm/notifications.ts) GERÇEK yerel Supabase oturumuyla
 * çağırabilmesi için yükleyici kancası: birim testlerinin "@/…" takma ad çözümü (tests/unit/alias-hooks.mjs) + Next'in sunucu
 * koşulu (react-server; 'server-only' işaretleyicisi boş modüle çözülür). Yalnız test çalıştırıcısında, açıkça
 * `register(...)` ile yüklenir; uygulama derlemesini etkilemez.
 */
import { resolve as aliasResolve } from '../unit/alias-hooks.mjs';

export async function resolve(specifier, context, next) {
  const conditions = context.conditions?.includes('react-server') ? context.conditions : [...(context.conditions ?? []), 'react-server'];
  return aliasResolve(specifier, { ...context, conditions }, next);
}
