import 'server-only';
import { permanentRedirect, redirect } from 'next/navigation';
import { safeSitePath } from '@/lib/site-path';

/**
 * Yönetim panelinde tanımlanan yönlendirmeyi uygular. Kalıcı kurallar
 * (301/308) 308 ile, geçici kurallar (302/307) 307 ile gönderilir; Next.js
 * sayfa içi yönlendirmelerde bu iki kodu kullanır (arama motorları 308'i
 * 301 ile aynı şekilde değerlendirir). Hedef burada da yalnız site içi yola indirgenir.
 */
export function followRedirect(target: { to_path: string; status_code: number }): never {
  const path = safeSitePath(target.to_path);
  if (target.status_code === 302 || target.status_code === 307) redirect(path);
  permanentRedirect(path);
}
