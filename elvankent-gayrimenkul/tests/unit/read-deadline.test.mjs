// Okuma süre sınırı: yanıt vermeyen veritabanında okuma sınırda hata verir, yazma kesilmez; önbellek ayarı ve istek aynen geçer.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { isReadRequest, READ_RPCS, READ_TIMEOUT_MS, withReadDeadline } from '../../src/lib/supabase/read-deadline.ts';

const LIMIT = 150;
/** Yanıt, `release` çağrılana dek gelmez */
let server;
let base;
let held = [];
let hits = [];
let bodyOnly = false;

before(async () => {
  server = createServer((req, res) => {
    hits.push(`${req.method} ${req.url.split('?')[0]}`);
    if (bodyOnly) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('[');
    }
    held.push(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const client = () => {
  held = [];
  hits = [];
  bodyOnly = false;
  return createClient(base, 'anahtar', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: withReadDeadline(undefined, LIMIT) } });
};
const nextHeld = async (n = 1) => {
  while (held.length < n) await new Promise((r) => setImmediate(r));
};
const pending = Symbol('bekliyor');
/** Sınırın iki katı kadar beklenir: iş hâlâ sürüyorsa `pending` */
const stillPending = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r(pending), LIMIT * 2))]);

describe('yanıt vermeyen veritabanı', () => {
  test('select, okuyan işlev ve oturum doğrulaması sınırda hata verir; yeniden denenmez', async () => {
    for (const [read, path] of [
      [(db) => db.from('customers').select('id'), 'GET /rest/v1/customers'],
      [(db) => db.from('customers').select('id', { head: true, count: 'exact' }), 'HEAD /rest/v1/customers'],
      [(db) => db.rpc('session_context', {}), 'POST /rest/v1/rpc/session_context'],
      [(db) => db.auth.getUser('a.b.c'), 'GET /auth/v1/user'],
    ]) {
      const res = await read(client());
      assert.match(res.error.message, /yanıt vermedi/, path);
      assert.deepEqual(hits, [path]);
    }
  });

  test('başlık gelip gövde takılırsa da sınır işler', async () => {
    const db = client();
    bodyOnly = true;
    const { data, error } = await db.from('customers').select('id');
    assert.equal(data, null);
    assert.match(error.message, /yanıt vermedi/);
  });

  test('ekleme, güncelleme, silme ve yazan işlev kesilmez; yanıt gelince tamamlanır', async () => {
    for (const write of [
      (db) => db.from('leads').insert({ a: 1 }).select('id'),
      (db) => db.from('leads').update({ a: 1 }).eq('id', 1),
      (db) => db.from('leads').delete().eq('id', 1),
      (db) => db.rpc('submit_lead', {}),
    ]) {
      const run = write(client()).then((r) => r);
      await nextHeld();
      assert.equal(await stillPending(run), pending, hits[0]);
      held[0].writeHead(200, { 'Content-Type': 'application/json' });
      held[0].end('[]');
      assert.equal((await run).error, null, hits[0]);
    }
  });
});

test('istek aynen geçer: signal eklenmez, önbellek ayarı korunur, zamanlayıcı kalmaz', async () => {
  const seen = [];
  const send = async (input, init) => {
    seen.push([input, init]);
    return Response.json([{ id: 1 }], { status: 206, headers: { 'content-range': '0-0/5' } });
  };
  const init = { method: 'GET', headers: { a: 'b' }, next: { tags: ['t'], revalidate: 300 } };
  const res = await withReadDeadline(send)(`${base}/rest/v1/properties`, init);
  assert.equal(seen[0][1], init);
  assert.equal('signal' in seen[0][1], false);
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), '0-0/5');
  assert.deepEqual(await res.json(), [{ id: 1 }]);
});

test('dosya deposu, giriş ve oturum yenileme kapsam dışı', () => {
  for (const [url, method] of [['/storage/v1/object/a', 'GET'], ['/auth/v1/token', 'POST'], ['/auth/v1/user', 'PUT'], ['/rest/v1/leads', 'POST'], ['/rest/v1/leads', 'PATCH'], ['/rest/v1/rpc/submit_lead', 'POST']])
    assert.equal(isReadRequest(base + url, method), false, `${method} ${url}`);
  assert.equal(READ_TIMEOUT_MS, 10_000);
});

describe('okuyan işlev listesi veritabanı tanımlarıyla uyumlu', () => {
  const files = (dir, ext) =>
    readdirSync(new URL(`../../${dir}/`, import.meta.url), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && ext.test(e.name))
      .map((e) => readFileSync(`${e.parentPath}/${e.name}`, 'utf8'));
  const sql = files('supabase', /\.sql$/).join('\n');
  const called = new Set(files('src', /\.tsx?$/).flatMap((t) => [...t.matchAll(/\.rpc\(\s*'(\w+)'/g)].map((m) => m[1])));
  /** Her tanımı stable/immutable ise okur; tek bir volatile tanım bile yazabilir demektir */
  const readsOnly = (name) => {
    const defs = [...sql.matchAll(new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\(([\\s\\S]*?)\\bas\\s+\\$`, 'gi'))];
    return defs.length > 0 && defs.every((d) => /\b(stable|immutable)\b/i.test(d[1]));
  };

  test('listedeki her işlev yalnız okur; kodun çağırdığı her okuyan işlev listededir', () => {
    assert.deepEqual([...READ_RPCS].filter((n) => !readsOnly(n)), []);
    assert.deepEqual([...called].filter((n) => readsOnly(n) && !READ_RPCS.has(n)), []);
  });
});

test('sunucu istemcilerinin hepsi sınırı kullanır', () => {
  const text = readFileSync(new URL('../../src/lib/supabase/server.ts', import.meta.url), 'utf8');
  assert.equal(text.match(/create(?:Server)?Client<Database>\(/g).length, text.match(/fetch: withReadDeadline\(/g).length);
});
