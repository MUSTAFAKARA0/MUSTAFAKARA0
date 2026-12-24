import { NextResponse } from 'next/server';
import { dilMi } from '@/i18n/panel-cerez';
import { isSameOrigin } from '@/lib/same-origin';
import { panelDiliAcik, panelDiliSec } from '@/platform/auth/panel-dili';

/** Yalnız ofis paneli içine dönülür (açık yönlendirme yok); seçim ucunun kendisine dönülmez */
function donus(deger: FormDataEntryValue | null): string {
  const yol = typeof deger === 'string' ? deger : '';
  return /^\/admin(\/|\?|$)[\x21-\x7e]*$/.test(yol) && !yol.includes('\\') && !yol.startsWith('/admin/dil') ? yol : '/admin';
}

/**
 * Panel dili seçimi: düz HTML formu (POST). Sunucu eylemi değildir: tam sayfa gezinme olduğu için kaydedilmemiş form uyarısı
 * çalışır ve JavaScript'siz giriş sayfasında da işler. Oturum gerekmez (giriş sayfası); `PANEL_DIL` kapalıysa 404'tür.
 */
export async function POST(request: Request) {
  if (!panelDiliAcik()) return new NextResponse(null, { status: 404 });
  if (!isSameOrigin(request)) return new NextResponse(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const dil = form?.get('dil');
  if (!form || !dilMi(dil)) return new NextResponse(null, { status: 400 });
  await panelDiliSec(dil);
  return new NextResponse(null, { status: 303, headers: { Location: donus(form.get('don')), 'Cache-Control': 'no-store' } });
}
