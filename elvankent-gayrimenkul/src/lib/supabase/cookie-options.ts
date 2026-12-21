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
 * `secure` burada yazılmaz: canlı yalnız HTTPS'tir (HSTS) ve yerel/CI E2E HTTP üzerinden çalışır.
 */
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
} as const satisfies CookieOptionsWithName;
