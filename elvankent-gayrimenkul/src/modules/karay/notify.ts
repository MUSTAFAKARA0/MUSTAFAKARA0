import 'server-only';
import { createServiceClient } from '@/lib/supabase/server';
import { readOrThrow } from '@/lib/supabase/read';
import { sendEmail } from '@/modules/notifications/email';

/**
 * Yeni KARAY talebi → Platform › KARAY ayarları'ndaki bildirim adreslerine e-posta. İletide kişinin adı, iletişim bilgisi
 * ve mesajı YOKTUR: talep silinince posta kutusunda kopyası kalmaz; ayrıntı konsoldadır.
 * Adres yoksa veya e-posta sağlayıcısı yapılandırılmamışsa sessizce atlanır (talep yine
 * de Platform › KARAY talepleri ekranındadır). Kiracı bildirimlerinden tamamen ayrıdır.
 */
export async function notifyPlatformLead(leadId: string): Promise<void> {
  const service = createServiceClient();
  if (!service) return;
  const [{ data: settings }, { data: lead }] = await Promise.all([
    readOrThrow('Platform ayarları', service.from('platform_settings').select('lead_notify_emails').eq('id', true).maybeSingle()),
    readOrThrow('KARAYS talepleri', service.from('platform_leads').select('kind').eq('id', leadId).maybeSingle()),
  ]);
  const to = settings?.lead_notify_emails ?? [];
  if (!lead || to.length === 0) return;
  const kind = lead.kind === 'demo' ? 'demo talebi' : 'bilgi talebi';
  const text = `Yeni bir ${kind} geldi.\n\nAyrıntı ve yanıt: Platform › KARAYS talepleri.`;
  const html = `<p>Yeni bir <strong>${kind}</strong> geldi.</p><p>Ayrıntı ve yanıt: Platform › KARAYS talepleri.</p>`;
  const result = await sendEmail({ to, subject: `KARAYS · yeni ${kind}`, text, html }, { idempotencyKey: `platform-lead/${leadId}` });
  if (!result.ok && !('skipped' in result && result.skipped)) console.warn('[karay-lead] bildirim gönderilemedi', result.error);
}
