import 'server-only';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { E_POSTA } from '@/i18n/tr/ortak/e-posta';
import { createServiceClient } from '@/lib/supabase/server';
import { dilAnahtari, platformAlicilari } from '@/modules/notifications/alici-dili';
import { sendEmail } from '@/modules/notifications/email';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Yeni KARAY talebi → Platform › KARAY ayarları'ndaki bildirim adreslerine e-posta.
 * Adres yoksa veya e-posta sağlayıcısı yapılandırılmamışsa sessizce atlanır (talep yine
 * de Platform › KARAY talepleri ekranındadır). Kiracı bildirimlerinden tamamen ayrıdır.
 */
export async function notifyPlatformLead(leadId: string): Promise<void> {
  const service = createServiceClient();
  if (!service) return;
  const [{ data: settings }, { data: lead }] = await Promise.all([
    service.from('platform_settings').select('lead_notify_emails').eq('id', true).maybeSingle(),
    service.from('platform_leads').select('kind, full_name, email, phone, company, city, message').eq('id', leadId).maybeSingle(),
  ]);
  const to = settings?.lead_notify_emails ?? [];
  if (!lead || to.length === 0) return;
  for (const { dil, adresler } of await platformAlicilari(service, to)) {
    const t = ceviriciSunucu(E_POSTA, dil);
    const kind = t(lead.kind === 'demo' ? 'karays.demo' : 'karays.bilgi');
    const rows = (
      [
        [t('talep.ad'), lead.full_name],
        [t('talep.eposta'), lead.email],
        [t('talep.telefon'), lead.phone],
        [t('karays.ofis'), lead.company],
        [t('karays.sehir'), lead.city],
        [t('talep.mesaj'), lead.message],
      ] as [string, string | null][]
    ).filter(([, v]) => v);
    const text = `${kind}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${t('karays.yanit')}`;
    const html = `<p><strong>${kind}</strong></p><table>${rows
      .map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#5b6b85">${k}</td><td>${escapeHtml(v!)}</td></tr>`)
      .join('')}</table><p>${t('karays.yanit')}</p>`;
    const result = await sendEmail({ to: adresler, subject: `KARAYS · ${kind}: ${lead.full_name}`, text, html, replyTo: lead.email ?? undefined }, { idempotencyKey: dilAnahtari(`platform-lead/${leadId}`, dil) }); // i18n-disi: marka adı
    if (!result.ok && !('skipped' in result && result.skipped)) console.warn('[karay-lead] bildirim gönderilemedi', result.error);
  }
}
