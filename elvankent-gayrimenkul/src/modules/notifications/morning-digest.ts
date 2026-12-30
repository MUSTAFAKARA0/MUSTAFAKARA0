import type { EmailMessage } from '@/modules/notifications/email';

/**
 * P2-C2 · Sabah özeti e-postası (yalnız SAYILAR). Müşteri adı, telefon, not ya da görev metni İÇERMEZ: içerik veritabanında
 * (digest_compose) kullanıcının kendi yetkisi ve görünürlüğüyle sayılır; e-postada yalnız ofis adı ve sayılar yer alır.
 * Bağlantı sabit: {site}/admin/bugun (oturum açmayı ister; e-postadaki bağlantı kimlik doğrulamaz).
 */
export interface DigestCounts {
  org: string;
  tasks_enabled: boolean;
  overdue_tasks: number;
  today_tasks: number;
  priority_tasks: number;
  today_appointments: number;
  new_leads: number;
  follow_ups: number;
}

const NUM_KEYS = ['overdue_tasks', 'today_tasks', 'priority_tasks', 'today_appointments', 'new_leads', 'follow_ups'] as const;

/** Veritabanı yanıtını doğrular; beklenmeyen biçimde null (gönderilmez) */
export function parseDigestCounts(raw: unknown): DigestCounts | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Partial<DigestCounts> = {
    org: typeof r.org === 'string' && r.org.trim() ? r.org.trim().slice(0, 80) : 'Ofisiniz',
    tasks_enabled: r.tasks_enabled === true,
  };
  for (const k of NUM_KEYS) {
    const n = Number(r[k]);
    if (!Number.isFinite(n) || n < 0) return null;
    out[k] = Math.min(Math.floor(n), 9999);
  }
  return out as DigestCounts;
}

/** Sayılarda iş yoksa e-posta gönderilmez (boş özet gürültü olur) */
export function digestIsEmpty(c: DigestCounts): boolean {
  return NUM_KEYS.every((k) => c[k] === 0);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const dateLabel = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', weekday: 'long' });

export function buildMorningDigestEmail(c: DigestCounts, input: { siteUrl: string; localDate: string }): Omit<EmailMessage, 'to'> {
  const link = `${input.siteUrl.replace(/\/+$/, '')}/admin/bugun`;
  const settings = `${input.siteUrl.replace(/\/+$/, '')}/admin/hesap#bildirim`;
  const day = dateLabel.format(new Date(`${input.localDate}T09:00:00+03:00`));
  const rows: [string, number, boolean][] = [
    ...(c.tasks_enabled
      ? ([
          ['Geciken görev', c.overdue_tasks, c.overdue_tasks > 0],
          ['Bugünkü görev', c.today_tasks, false],
        ] as [string, number, boolean][])
      : []),
    ['Bugünkü randevu', c.today_appointments, false],
    ['Yeni müşteri talebi', c.new_leads, false],
    ['Takibi gelen talep', c.follow_ups, c.follow_ups > 0],
    ...(c.tasks_enabled ? ([['Yüksek öncelikli açık görev', c.priority_tasks, false]] as [string, number, boolean][]) : []),
  ];
  const head = c.tasks_enabled && c.overdue_tasks > 0 ? `${c.overdue_tasks} geciken görev` : `${c.today_appointments} randevu`;
  const subject = `Günaydın · ${c.org} · ${head}`;
  const intro = `${day} için iş özetiniz. Ayrıntılar yalnız panelde, oturum açtıktan sonra görünür.`;
  const foot = 'Bu e-postayı sabah özetini açtığınız için alıyorsunuz. Kapatmak için panelde Hesabım → Bildirimler.';
  const text = [intro, '', ...rows.map(([l, n]) => `${l}: ${n}`), '', `Bugün ekranı: ${link}`, '', foot, `Ayar: ${settings}`].join('\n');
  const tr = rows
    .map(
      ([l, n, warn]) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #eef1ef;font-size:14px">${escapeHtml(l)}</td><td align="right" style="padding:8px 0;border-bottom:1px solid #eef1ef;font-size:16px;font-weight:bold;color:${warn ? '#b42318' : '#1d2321'}">${n}</td></tr>`,
    )
    .join('');
  const html = `<!doctype html><html lang="tr"><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1d2321">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #dfe3e1">
<tr><td style="padding:20px 24px 4px;font-size:18px;font-weight:bold">Günaydın · ${escapeHtml(c.org)}</td></tr>
<tr><td style="padding:0 24px 12px;font-size:14px;line-height:1.5;color:#3d4643">${escapeHtml(intro)}</td></tr>
<tr><td style="padding:0 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${tr}</table></td></tr>
<tr><td style="padding:12px 24px 16px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0e4d45;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:10px">Bugün ekranını aç</a></td></tr>
<tr><td style="padding:0 24px 24px;font-size:12.5px;line-height:1.5;color:#5d6763">${escapeHtml(foot)} <a href="${escapeHtml(settings)}" style="color:#0e4d45">Ayarı değiştir</a></td></tr>
</table>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

/** Gönderim yalnız MORNING_DIGEST_ENABLED=1 iken açıktır; zamanlanmış görev ve Hesabım ekranı aynı kurala bakar */
export const morningDigestSending = (): boolean => process.env.MORNING_DIGEST_ENABLED === '1';
