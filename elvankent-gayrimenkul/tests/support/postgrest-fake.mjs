/**
 * Gerçek supabase-js istemcisinin ürettiği istekleri yakalayan küçük PostgREST taklidi (ağ yok). İki gerçek sınırı uygular:
 *   - istek başına en çok 1.000 satır (limit / range daha büyük olsa da),
 *   - 8 KB'ı aşan adres satırı 414 ile reddedilir.
 * `answer({ table, params, method, url })` → satırlar (dizi), { rows, count } ya da { status, body }.
 * Süzgeçleri UYGULAMAZ: testler isteğin biçimini `calls` üzerinden denetler.
 */
import { register } from 'node:module';
import { createClient } from '@supabase/supabase-js';

// Sunucu modülleri 'next/headers' gibi uzantısız adları içe aktarır; Node ESM çözümlemesinde next/headers.js'e eşlenir (yalnız test)
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { return n(/^next\\/(server|headers|cache|navigation)$/.test(s) ? s + '.js' : s, c); }"), import.meta.url);

export const MAX_ROWS = 1000;
export const MAX_REQUEST_LINE = 8192;

export function postgrestFake(answer) {
  const calls = [];
  const fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    const method = (init.method ?? 'GET').toUpperCase();
    const target = url.pathname + url.search;
    const call = { table: url.pathname.replace(/^\/rest\/v1\//, ''), params: url.searchParams, method, url: target, body: init.body };
    calls.push(call);
    if (`${method} ${target} HTTP/1.1`.length > MAX_REQUEST_LINE) return new Response('<html>414 Request-URI Too Large</html>', { status: 414 });
    const result = await answer(call);
    if (result?.status) return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'content-type': 'application/json' } });
    const all = Array.isArray(result) ? result : result.rows;
    const total = Array.isArray(result) ? all.length : (result.count ?? all.length);
    const from = Number(url.searchParams.get('offset') ?? 0);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? MAX_ROWS), MAX_ROWS);
    const page = all.slice(from, from + limit);
    const range = page.length ? `${from}-${from + page.length - 1}` : '*';
    return new Response(method === 'HEAD' ? null : JSON.stringify(page), { status: 200, headers: { 'content-type': 'application/json', 'content-range': `${range}/${total}` } });
  };
  const supabase = createClient('http://sahte.test', 'anon', { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch } });
  return { calls, fetch, supabase };
}

export const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
