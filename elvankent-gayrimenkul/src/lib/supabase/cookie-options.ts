import type { CookieOptionsWithName } from '@supabase/ssr';

/**
 * Supabase oturum çerezi (`sb-…-auth-token`, büyük oturumlarda `.0`, `.1` parçaları) seçenekleri (G-SEC-09b).
 *
 * `@supabase/ssr` varsayılanı `httpOnly: false`'tur: çerez erişim ve YENİLEME jetonunu taşır ve tarayıcıdaki
 * herhangi bir betik (ör. bir XSS) çerez deposundan okuyabilir. Bu uygulamada oturumu yalnız sunucu kullanır
 * (`createServerClient`: `lib/supabase/server.ts` ve `proxy.ts`); tarayıcı tarafında Supabase istemcisi yoktur,
 * yükleme motoru oturum jetonu yerine sunucunun verdiği imzalı bileti kullanır. Bu yüzden çerez HttpOnly olur.
 *
 * İki `createServerClient` çağrısı da bu sabiti kullanmalıdır; biri unutulursa proxy'nin yenilediği çerez
 * yeniden HttpOnly olmadan yazılır (`tests/unit/session-cookie.test.mjs` iki çağrıyı da denetler).
 * `secure` (L-2): üretim derlemesinde (NODE_ENV=production) açıktır; uygulamanın kendi çerezleriyle (`eg_active_org`,
 * `eg_site_preview`) aynı kural. Tarayıcılar localhost'u güvenli bağlam saydığından yerel/CI E2E (HTTP + `next start`) çalışır;
 * geliştirme sunucusunda (NODE_ENV=development) kapalıdır.
 */
export function sessionCookieOptions(env: { NODE_ENV?: string } = process.env) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: env.NODE_ENV === 'production',
  } as const satisfies CookieOptionsWithName;
}

export const SESSION_COOKIE_OPTIONS = sessionCookieOptions();

/** Oturum çerezinin ömrü. Her yenilemede (panel kullanıldıkça, yaklaşık saatte bir) baştan başlar; çerez sayfası aynı süreyi yazar. */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** `@supabase/ssr` yazdığı her çereze kendi süresini (400 gün) koyar, `cookieOptions.maxAge` bunu değiştirmez; süre yazarken düzeltilir. */
export function sessionCookieWrite<T extends { maxAge?: number }>(options: T): T {
  return options.maxAge === 0 ? options : { ...options, maxAge: SESSION_MAX_AGE_SECONDS };
}
