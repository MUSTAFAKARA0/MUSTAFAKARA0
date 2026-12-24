import { NextResponse } from 'next/server';
import { BILDIRIM } from '@/i18n/tr/panel/bildirim';
import { panelT } from '@/platform/auth/panel-dili';
import { getOrgContext } from '@/platform/auth/session';
import { loadNotifications, unreadCount } from '@/modules/crm/notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * Bildirim zili. Varsayılan: yalnız okunmamış sayısı (hafif yoklama). `?tam=1`: hatırlatma / bugün / gecikme bildirimlerini
 * üretir (tekil) ve son 20 bildirimi döndürür. Başka siteden gelen istek reddedilir; ofis istemciden alınmaz.
 */
export async function GET(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false }, 403);
  const ctx = await getOrgContext();
  if (!ctx) return json({ ok: false }, 401);
  const full = new URL(request.url).searchParams.get('tam') === '1';
  if (!full) return json({ ok: true, unread: await unreadCount(ctx) });
  const result = await loadNotifications(ctx, await panelT(BILDIRIM));
  return json(result, result.ok ? 200 : 500);
}
