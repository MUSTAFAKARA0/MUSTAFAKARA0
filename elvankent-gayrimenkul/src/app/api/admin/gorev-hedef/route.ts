import { NextResponse } from 'next/server';
import { getOrgContext } from '@/platform/auth/session';
import { searchTaskTargets } from '@/modules/crm/notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Görev düzenleyicisi: müşteri (`tur=musteri`) veya ilan (`tur=ilan`) arama; yalnız çağıranın görebildiği kayıtlar. */
export async function GET(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ items: [] }, 403);
  const ctx = await getOrgContext();
  if (!ctx) return json({ items: [] }, 401);
  if (ctx.siteOnly) return json({ items: [] }, 403);
  const params = new URL(request.url).searchParams;
  const tur = params.get('tur');
  if (tur !== 'musteri' && tur !== 'ilan') return json({ items: [] }, 400);
  const items = await searchTaskTargets(ctx, tur === 'musteri' ? 'customer' : 'property', params.get('q') ?? '');
  return json({ items });
}
