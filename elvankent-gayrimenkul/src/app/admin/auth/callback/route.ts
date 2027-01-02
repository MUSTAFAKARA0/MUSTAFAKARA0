import { localPath } from '@/lib/local-path';
import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_ADMIN_LANDING } from '@/platform/auth/landing';
import type { EmailOtpType } from '@supabase/supabase-js';
import { isSameOrigin } from '@/lib/same-origin';
import { createSessionClient } from '@/lib/supabase/server';
import { ACCOUNT_LINK_PARAM, accountLinkMatches, openSessionUser } from '@/platform/auth/account-link';

const OTP_TYPES: EmailOtpType[] = ['recovery', 'invite', 'magiclink', 'email', 'signup', 'email_change'];

function safeNext(value: string | null): string {
  // KARAY platform şifre yenileme sayfası: yalnızca bu tam adres (platform konsoluna DEĞİL)
  if (value === '/platform/sifre-yenile') return value;
  return value && /^\/admin(\/|\?|$)/.test(value) && /^\/admin(\/|$)/.test(localPath(value)) && !value.startsWith('//') ? value : DEFAULT_ADMIN_LANDING;
}

type LinkParams = Pick<URLSearchParams, 'get'>;

/** Kodu kullanır: oturum çerezi yazılır ve `next` adresine gidilir; kod geçersizse istek sayfasına dönülür */
async function openLink(request: NextRequest, params: LinkParams, status: 303 | 307): Promise<NextResponse> {
  const next = safeNext(params.get('next'));
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const type = params.get('type') as EmailOtpType | null;
  const supabase = await createSessionClient();

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  const failed = next.startsWith('/platform') ? '/platform/sifremi-unuttum?hata=gecersiz' : '/admin/sifremi-unuttum?hata=gecersiz';
  return redirectTo(new URL(ok ? next : failed, request.url), status);
}

function redirectTo(target: URL, status: 303 | 307): NextResponse {
  const response = NextResponse.redirect(target, status);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

/**
 * E-posta bağlantılarının dönüş adresi (şifre sıfırlama, davet).
 *  - PKCE akışı: ?code=... → oturuma çevrilir
 *  - Özel e-posta şablonu: ?token_hash=...&type=recovery → doğrulanır
 * Başarılıysa oturum çerezi yazılır ve `next` adresine gidilir. Bu tarayıcıda oturum açıksa ve bağlantının aynı hesaba
 * ait olduğu doğrulanamıyorsa kod KULLANILMADAN onay sayfasına gidilir; oturum ancak oradaki düğmeyle (POST) değişir.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get('token_hash');
  if (params.get('code') || tokenHash) {
    const open = await openSessionUser(await createSessionClient());
    if (open && (open === 'unknown' || params.get('code') || !accountLinkMatches(params.get(ACCOUNT_LINK_PARAM), open.id, tokenHash))) {
      const ask = new URL('/admin/auth/onay', request.url);
      for (const name of ['code', 'token_hash', 'type', 'next']) {
        const value = params.get(name);
        if (value) ask.searchParams.set(name, value);
      }
      return redirectTo(ask, 307);
    }
  }
  return openLink(request, params, 307);
}

/** Onay sayfasındaki düğme: yalnız bu siteden gelen form kabul edilir */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse('Forbidden', { status: 403 });
  const form = await request.formData();
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' && value ? value : null;
  };
  return openLink(request, { get: text }, 303);
}
