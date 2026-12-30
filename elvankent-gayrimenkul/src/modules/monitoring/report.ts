import { siteEnv } from '@/lib/site-env';

/**
 * Hata raporlama (sağlayıcıdan bağımsız, ek SDK gerektirmez).
 *
 *  1) Her hata tek satır JSON olarak loglanır → Vercel › Logs / Log Drains.
 *  2) SENTRY_DSN tanımlıysa Sentry'ye (envelope HTTP API) gönderilir.
 *  3) ERROR_WEBHOOK_URL tanımlıysa JSON gönderilir ({ text } alanı Slack/Discord
 *     uyumlu webhook'larda doğrudan mesaj olarak görünür).
 *
 * Gizlilik: istek başlıkları, çerezler, form verisi ve sorgu parametreleri
 * (ör. şifre sıfırlama kodu) ASLA gönderilmez; mesajlardaki e-posta, telefon
 * ve uzun anahtar benzeri değerler maskelenir; veritabanı hatasındaki kayıt içeriği atılır.
 * Sınır: başka yerden gelen düz metindeki kişi adı tanınmaz.
 */

export interface ErrorReport {
  kind: 'server' | 'client';
  message: string;
  name?: string;
  digest?: string;
  stack?: string;
  path?: string;
  method?: string;
  routePath?: string;
  routeType?: string;
  source?: string;
}

const MAX = 1000;

/** Hata metninin sonu: ek kod, yığın izi ya da metnin kendisi biter */
const END = String.raw`(?=\s*(?:\(code=|\n\s+at |$))`;
/** Veritabanının hata iletisine kattığı kayıt içeriği; kural adı, sütun adları ve hata kodu kalır */
const ROW_CONTENT: [RegExp, string][] = [
  [new RegExp(String.raw`(Failing row contains )\([\s\S]*?${END}`, 'g'), '$1([satır])'],
  [/(Key \([^)\n]*\))=\([\s\S]*?\)(?= (?:already exists|is not present|is still referenced|conflicts with|is duplicated))/g, '$1=([değer])'],
  [/((?:invalid input (?:syntax|value)|malformed \w+ literal|out of range)[^"\n]*: )"[\s\S]*?"(?=\s|$)/g, '$1"[değer]"'],
];

export function scrub(value: string | undefined, max = MAX): string | undefined {
  if (!value) return value;
  return ROW_CONTENT.reduce((text, [pattern, to]) => text.replace(pattern, to), value)
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi, '[e-posta]')
    .replace(/\+?\d[\d\s()-]{8,}\d/g, '[telefon]')
    .replace(/\b(ey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,})\b/g, '[jwt]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[anahtar]')
    .slice(0, max);
}

/** Sorgu parametreleri ve parça (#) atılır */
export function cleanPath(path: string | undefined): string | undefined {
  if (!path) return path;
  // Eski biçimli sunum bağlantısında (/koleksiyon/<anahtar>) erişim anahtarı rapora yazılmaz
  return path
    .split(/[?#]/)[0]
    .replace(/(\/koleksiyon\/)[^/]+/g, '$1[gizli]')
    .slice(0, 300);
}

// Aynı hata kısa sürede tekrar ederse dış servislere yalnızca bir kez gönderilir (log her zaman yazılır)
const recent = new Map<string, number>();
function shouldForward(key: string): boolean {
  const now = Date.now();
  for (const [k, t] of recent) if (now - t > 60_000) recent.delete(k);
  if (recent.has(key)) return false;
  recent.set(key, now);
  return recent.size < 500;
}

function parseDsn(dsn: string): { endpoint: string; publicKey: string } | null {
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, '');
    if (!u.username || !projectId) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/`, publicKey: u.username };
  } catch {
    return null;
  }
}

async function toSentry(report: ErrorReport, dsn: string): Promise<void> {
  const target = parseDsn(dsn);
  if (!target) throw new Error('DSN çözülemedi');
  const eventId = crypto.randomUUID().replace(/-/g, '');
  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: report.kind === 'client' ? 'javascript' : 'node',
    level: 'error',
    environment: siteEnv(),
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    transaction: report.routePath ?? report.path,
    tags: { kind: report.kind, route_type: report.routeType, digest: report.digest },
    request: report.path ? { url: report.path, method: report.method } : undefined,
    exception: { values: [{ type: report.name ?? 'Error', value: report.message, stacktrace: undefined }] },
    extra: report.stack ? { stack: report.stack } : undefined,
  };
  const body = [JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }), JSON.stringify({ type: 'event' }), JSON.stringify(event)].join('\n');
  const res = await fetch(target.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=emlak-platform/1.0`,
    },
    body,
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/**
 * Kanal iletisi düz metindir: rapordaki metin (tarayıcıdan da gelir) biçimlendirme, bağlantı ya da bahsetme olarak yorumlanmasın.
 * &, <, > kanal biçiminin kaçışlarıyla yazılır; @ işaretinden sonra görünmez boşluk konur.
 */
function plainChannelText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/@/g, '@\u200b');
}

async function toWebhook(report: ErrorReport, webhook: string): Promise<void> {
  const text = `[${siteEnv()}] ${report.kind === 'client' ? 'Tarayıcı' : 'Sunucu'} hatası: ${report.message}${report.path ? ` (${report.method ?? ''} ${report.path})` : ''}${report.digest ? ` digest=${report.digest}` : ''}`;
  const res = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: plainChannelText(text.slice(0, 1500)), allowed_mentions: { parse: [] }, ...report, environment: siteEnv() }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// Kullanıcının bağlantıyı kesmesi gibi uygulama hatası olmayan durumlar
const IGNORED = [/destination stream closed early/i, /aborted/i, /ResizeObserver loop/i, /Load failed$/i, /NetworkError when attempting to fetch/i];

export async function reportError(input: ErrorReport): Promise<void> {
  if (IGNORED.some((re) => re.test(input.message))) return;
  const report: ErrorReport = {
    ...input,
    message: scrub(input.message) ?? 'Bilinmeyen hata',
    stack: scrub(input.stack, 4000),
    path: cleanPath(input.path),
  };
  // Tek satır JSON: Vercel loglarında aranabilir ("level":"error")
  console.error(JSON.stringify({ level: 'error', source: 'app', ...report, stack: undefined, env: siteEnv() }));

  const key = `${report.kind}:${report.digest ?? report.message}:${report.path ?? ''}`;
  if (!shouldForward(key)) return;
  const targets: [string, Promise<void>][] = [];
  if (process.env.SENTRY_DSN) targets.push(['sentry', toSentry(report, process.env.SENTRY_DSN)]);
  if (process.env.ERROR_WEBHOOK_URL) targets.push(['webhook', toWebhook(report, process.env.ERROR_WEBHOOK_URL)]);
  // Raporlama hatası uygulamayı etkilemez; ama sessiz de kalmaz: yanlış/süresi dolmuş DSN, kota (429) veya ağ hatası
  // Vercel loglarında "source":"monitoring" satırıyla görünür. Adres ve anahtar loglanmaz: yalnız hedef adı ve neden.
  const results = await Promise.allSettled(targets.map(([, task]) => task));
  results.forEach((r, i) => {
    if (r.status !== 'rejected') return;
    const reason = r.reason instanceof Error ? (/^(HTTP \d{3}|DSN çözülemedi)$/.test(r.reason.message) ? r.reason.message : r.reason.name) : 'bilinmiyor';
    console.error(JSON.stringify({ level: 'warn', source: 'monitoring', message: 'Hata raporu iletilemedi', target: targets[i][0], reason, env: siteEnv() }));
  });
}

export interface MonitoringTestResult {
  target: 'sentry' | 'webhook';
  status: 'ok' | 'not_configured' | 'failed';
  /** Yalnız "HTTP 4xx/5xx", "DSN çözülemedi" ya da hata türü; adres ve anahtar asla */
  detail?: string;
}

/**
 * P1-D: hata bildiriminin canlıda gerçekten ulaştığını doğrular. Sahte (gerçek olmayan) bir olay, yapılandırılmış her hedefe
 * doğrudan gönderilir (tekrar süzgeci atlanır) ve hedef başına sonuç döner. Kişisel veri içermez.
 */
export async function sendMonitoringTest(): Promise<MonitoringTestResult[]> {
  const report: ErrorReport = {
    kind: 'server',
    name: 'KaraysMonitoringTest',
    message: 'KARAYS izleme testi: platform yöneticisi tarafından gönderildi (gerçek hata değil)',
    source: 'monitoring-test',
    routePath: '/platform/ayarlar',
  };
  console.error(JSON.stringify({ level: 'error', source: 'monitoring-test', message: report.message, env: siteEnv() }));
  const targets: [MonitoringTestResult['target'], string | undefined, (r: ErrorReport, v: string) => Promise<void>][] = [
    ['sentry', process.env.SENTRY_DSN, toSentry],
    ['webhook', process.env.ERROR_WEBHOOK_URL, toWebhook],
  ];
  const out: MonitoringTestResult[] = [];
  for (const [target, value, send] of targets) {
    if (!value) {
      out.push({ target, status: 'not_configured' });
      continue;
    }
    try {
      await send(report, value);
      out.push({ target, status: 'ok' });
    } catch (e) {
      const detail = e instanceof Error ? (/^(HTTP \d{3}|DSN çözülemedi)$/.test(e.message) ? e.message : e.name) : 'bilinmiyor';
      out.push({ target, status: 'failed', detail });
    }
  }
  return out;
}

