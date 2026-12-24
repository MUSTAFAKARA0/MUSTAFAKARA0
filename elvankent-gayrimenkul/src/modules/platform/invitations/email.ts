import 'server-only';
import type { Locale } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { E_POSTA } from '@/i18n/tr/ortak/e-posta';
import { formatDateTime } from '@/lib/format';
import type { EmailMessage } from '@/modules/notifications/email';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Sahip davet e-postası (P0.4). Bağlantı yalnızca gövdede bulunur; konu satırında token veya
 * bağlantı yoktur (bildirim önizlemeleri / posta sunucusu logları). Şifre içermez.
 */
export function buildInvitationEmail(input: { organizationName: string; link: string; expiresAt: string }, locale: Locale = 'tr'): Omit<EmailMessage, 'to'> {
  const t = ceviriciSunucu(E_POSTA, locale);
  const subject = t('davet.konu', { ofis: input.organizationName });
  const until = formatDateTime(input.expiresAt, locale);
  const intro = t('davet.giris', { ofis: input.organizationName });
  const note = t('davet.not', { tarih: until });
  const text = [`${t('davet.hosGeldiniz')}.`, '', intro, '', `${t('davet.etkinlestir')}: ${input.link}`, '', note].join('\n');
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1d2321">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #dfe3e1">
<tr><td style="padding:20px 24px 8px;font-size:18px;font-weight:bold">${t('davet.hosGeldiniz')}</td></tr>
<tr><td style="padding:0 24px 12px;font-size:14px;line-height:1.5;color:#3d4643">${escapeHtml(intro)}</td></tr>
<tr><td style="padding:8px 24px 16px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#0e4d45;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:10px">${t('davet.etkinlestir')}</a></td></tr>
<tr><td style="padding:0 24px 24px;font-size:12.5px;line-height:1.5;color:#5d6763">${escapeHtml(note)}</td></tr>
</table>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

/**
 * Ekip daveti e-postası (G-4). Metin, davetlinin KARAYS hesabı olup olmamasına göre DEĞİŞMEZ (sunucu davet açarken hesap
 * tablosuna bakmaz); kabul ekranı kişiye şifre belirleyeceğini ya da mevcut şifresiyle onaylayacağını gösterir.
 * Konu satırında token veya bağlantı yoktur. Dil: hesap tablosuna bakılmadığı için alıcının dili bilinmez, bugün hep Türkçe gönderilir.
 */
export function buildMemberInviteEmail(input: { organizationName: string; roleLabel: string; link: string; expiresAt: string }, locale: Locale = 'tr'): Omit<EmailMessage, 'to'> {
  const t = ceviriciSunucu(E_POSTA, locale);
  const subject = t('ekip.konu', { ofis: input.organizationName });
  const until = formatDateTime(input.expiresAt, locale);
  const intro = t('ekip.giris', { ofis: input.organizationName, rol: input.roleLabel });
  const note = t('ekip.not', { tarih: until });
  const text = [t('ekip.baslik'), '', intro, '', `${t('ekip.goruntule')}: ${input.link}`, '', note].join('\n');
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1d2321">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #dfe3e1">
<tr><td style="padding:20px 24px 8px;font-size:18px;font-weight:bold">${t('ekip.baslik')}</td></tr>
<tr><td style="padding:0 24px 12px;font-size:14px;line-height:1.5;color:#3d4643">${escapeHtml(intro)}</td></tr>
<tr><td style="padding:8px 24px 16px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#0e4d45;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:10px">${t('ekip.goruntule')}</a></td></tr>
<tr><td style="padding:0 24px 24px;font-size:12.5px;line-height:1.5;color:#5d6763">${escapeHtml(note)}</td></tr>
</table>
</td></tr></table></body></html>`;
  return { subject, text, html };
}
