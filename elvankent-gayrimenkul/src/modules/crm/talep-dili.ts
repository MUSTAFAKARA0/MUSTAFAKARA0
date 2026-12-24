import 'server-only';
import type { Locale } from '@/i18n/cekirdek';
import type { createServiceClient } from '@/lib/supabase/server';

/**
 * Talebin dili (leads.details.locale): veritabanı fonksiyonu ayrıntı almadığında (arama talebi, sunumdan randevu isteği) yeni talebe
 * sonradan eklenir. Yazılamazsa talep yine geçerlidir.
 */
export async function talepDiliniKaydet(supabase: NonNullable<ReturnType<typeof createServiceClient>>, orgId: string, leadId: string, locale: Locale, kaynak: string) {
  const { data, error } = await supabase.from('leads').select('details').eq('id', leadId).eq('organization_id', orgId).maybeSingle();
  const details = data?.details;
  if (error || !details || typeof details !== 'object' || Array.isArray(details)) {
    console.warn(`[${kaynak}] locale not saved`, error?.code);
    return;
  }
  const { error: yazma } = await supabase.from('leads').update({ details: { ...details, locale } }).eq('id', leadId).eq('organization_id', orgId);
  if (yazma) console.warn(`[${kaynak}] locale not saved`, yazma.code);
}
