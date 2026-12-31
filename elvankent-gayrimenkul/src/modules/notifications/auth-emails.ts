import 'server-only';
import { maskEmail } from '@/lib/format';
import { sendEmail, type EmailMessage, type EmailResult } from '@/modules/notifications/email';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Hesap e-postalarının ortak gövdesi; düğme yalnız bağlantılı iletide vardır */
function emailHtml(input: { subject: string; intro: string; note: string; cta?: { label: string; link: string } }): string {
  const button = input.cta
    ? `<tr><td style="padding:8px 24px 16px"><a href="${escapeHtml(input.cta.link)}" style="display:inline-block;background:#0e4d45;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:10px">${input.cta.label}</a></td></tr>\n`
    : '';
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1d2321">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #dfe3e1">
<tr><td style="padding:20px 24px 8px;font-size:18px;font-weight:bold">${escapeHtml(input.subject)}</td></tr>
<tr><td style="padding:0 24px 12px;font-size:14px;line-height:1.5;color:#3d4643">${escapeHtml(input.intro)}</td></tr>
${button}<tr><td style="padding:0 24px 24px;font-size:12.5px;line-height:1.5;color:#5d6763">${escapeHtml(input.note)}</td></tr>
</table>
</td></tr></table></body></html>`;
}

/**
 * Şifre sıfırlama e-postası (FAZ 0). Supabase Auth'un kendi e-posta servisi yerine KARAY'ın e-posta
 * sağlayıcısıyla gönderilir: aynı sağlayıcı, aynı gönderici kimliği; Supabase tarafında ayrı SMTP
 * ve her özel alan adı için ayrı "Redirect URL" tanımı gerekmez. Bağlantı yalnızca gövdededir
 * (konuda yok); süresi Supabase Auth'un e-posta bağlantısı süresidir (varsayılan 1 saat).
 */
export type PasswordResetReason = 'self' | 'office_password' | 'office_mfa';

/**
 * reason: 'self' = kişinin kendi isteği ("Şifremi unuttum"); 'office_password' / 'office_mfa' = ofis yöneticisinin başlattığı
 * sıfırlama (G-SEC-11). Ofis sıfırlamasında eski şifre zaten geçersizdir: "yok sayabilirsiniz" denmez, yeni bağlantı yolu yazılır.
 */
export function buildPasswordResetEmail(input: { link: string; platform: boolean; reason?: PasswordResetReason }): Omit<EmailMessage, 'to'> {
  const product = input.platform ? 'KARAYS platform' : 'Yönetim paneli';
  const reason = input.reason ?? 'self';
  const subject = reason === 'self' ? `${product} şifre yenileme` : `${product} şifrenizi belirleyin`;
  const intro =
    reason === 'self'
      ? `${product} hesabınız için şifre yenileme istendi. Yeni şifrenizi belirlemek için aşağıdaki bağlantıyı kullanın.`
      : `Ofis yöneticiniz ${product.toLowerCase()} hesabınız için şifre sıfırlama başlattı${reason === 'office_mfa' ? ' ve iki adımlı doğrulamanızı sıfırladı' : ''}. Önceki şifreniz artık geçersiz ve açık oturumlarınız kapatıldı. Yeni şifrenizi belirlemek için aşağıdaki bağlantıyı kullanın.${reason === 'office_mfa' ? ' Girişten sonra iki adımlı doğrulamayı yeniden kurun.' : ''}`;
  const note =
    reason === 'self'
      ? 'Bağlantı tek kullanımlıktır ve kısa süre geçerlidir. Bu isteği siz yapmadıysanız e-postayı yok sayabilirsiniz; şifreniz değişmez.'
      : 'Bağlantı tek kullanımlıktır ve kısa süre geçerlidir. Süresi dolarsa giriş sayfasındaki "Şifremi unuttum" ile yeni bağlantı isteyin. Bu işlemden haberiniz yoksa ofis sahibinize bildirin.';
  const cta = reason === 'self' ? 'Şifremi yenile' : 'Şifremi belirle';
  const text = [intro, '', `${cta}: ${input.link}`, '', note].join('\n');
  const html = emailHtml({ subject, intro, note, cta: { label: cta, link: input.link } });
  return { subject, text, html };
}

/** sendPasswordReset: tek alıcıya; aynı bağlantı için yeniden denemede çift e-posta gitmez */
export function sendPasswordResetEmail(to: string, input: { link: string; platform: boolean; reason?: PasswordResetReason; idempotencyKey: string }): Promise<EmailResult> {
  return sendEmail({ ...buildPasswordResetEmail(input), to: [to] }, { idempotencyKey: input.idempotencyKey });
}

/**
 * Şifre değişti bilgisi: yalnız haber verir. İçinde şifre, bağlantı, kod, IP ya da kişiye özel bilgi yoktur; metin herkes için
 * aynıdır (sıfırlama bağlantısıyla gelen oturumda alan bilinmez, ofis / platform ayrımı yapılmaz).
 */
export function buildPasswordChangedEmail(): Omit<EmailMessage, 'to'> {
  const subject = 'Hesap şifreniz değiştirildi';
  const intro = 'Yönetim paneli hesabınızın şifresi değiştirildi. Bu değişikliği siz yaptıysanız bir şey yapmanız gerekmez.';
  const note = "Siz yapmadıysanız hemen ofis yöneticinize ya da KARAYS'a başvurun. Bu ileti yalnız bilgi içindir.";
  return { subject, text: [intro, '', note].join('\n'), html: emailHtml({ subject, intro, note }) };
}

/**
 * Şifre değiştikten SONRA, yanıt gönderildikten sonra (after) çağrılır; hiçbir durumda istisna fırlatmaz: şifre değişikliğinin
 * sonucu bu gönderime bağlı değildir. E-posta ayarı yoksa sessizce geçilir; hata günlüğünde adres maskelidir.
 */
export async function notifyPasswordChanged(to: string | undefined, idempotencyKey: string): Promise<void> {
  if (!to) return;
  try {
    const sent = await sendEmail({ ...buildPasswordChangedEmail(), to: [to] }, { idempotencyKey, retries: 1 });
    if (!sent.ok && !sent.skipped) console.error('[password-changed] email failed', { to: maskEmail(to), provider: sent.provider, error: sent.error, attempts: sent.attempts });
  } catch (error) {
    console.error('[password-changed] email failed', { to: maskEmail(to), error: error instanceof Error ? error.name : 'unknown' });
  }
}
