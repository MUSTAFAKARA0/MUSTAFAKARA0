import 'server-only';
import { permanentRedirect, redirect } from 'next/navigation';
import type { Locale } from '@/i18n/cekirdek';
import { dilliYol } from '@/i18n/yol';
import { safeSitePath } from '@/lib/site-path';

/**
 * Yönetim panelinde tanımlanan yönlendirmeyi uygular. Kalıcı kurallar
 * (301/308) 308 ile, geçici kurallar (302/307) 307 ile gönderilir; Next.js
 * sayfa içi yönlendirmelerde bu iki kodu kullanır (arama motorları 308'i
 * 301 ile aynı şekilde değerlendirir). Hedef burada da yalnız site içi yola indirgenir.
 * İngilizce sayfada hedefin İngilizce karşılığına gidilir (dilliYol).
 */
export function followRedirect(target: { to_path: string; status_code: number }, locale: Locale = 'tr'): never {
  const path = dilliYol(locale, safeSitePath(target.to_path));
  if (target.status_code === 302 || target.status_code === 307) redirect(path);
  permanentRedirect(path);
}

/** Site içi yönlendirme (öneksiz yolla çağrılır): sayfanın dili korunur. Kiracı sitesinde çıplak `redirect('/…')` yerine. */
export function siteRedirect(path: string, locale: Locale = 'tr'): never {
  redirect(dilliYol(locale, path));
}
