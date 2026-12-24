import { NextResponse } from 'next/server';
import { konsolYoluCevrildi } from '@/i18n/konsol-yollari';
import { dilMi } from '@/i18n/panel-cerez';
import { isSameOrigin } from '@/lib/same-origin';
import { konsolDiliSec, panelDiliAcik } from '@/platform/auth/panel-dili';

/**
 * Konsol dili seçimi: düz HTML formu (POST), ofis panelindeki /admin/dil ile aynı kurallar. Yalnız çevrilmiş konsol ekranlarına
 * dönülür (açık yönlendirme yok). Oturum gerekmez (giriş sayfası); `PANEL_DIL` kapalıysa 404'tür.
 */
export async function POST(request: Request) {
  if (!panelDiliAcik()) return new NextResponse(null, { status: 404 });
  if (!isSameOrigin(request)) return new NextResponse(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const dil = form?.get('dil');
  if (!form || !dilMi(dil)) return new NextResponse(null, { status: 400 });
  await konsolDiliSec(dil);
  const don = form.get('don');
  return new NextResponse(null, { status: 303, headers: { Location: typeof don === 'string' && konsolYoluCevrildi(don) ? don : '/platform', 'Cache-Control': 'no-store' } });
}
