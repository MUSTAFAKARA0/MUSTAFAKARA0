import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

/** Konum içe aktarma betiği yerel sahte bir REST sunucusuna karşı çalışır; gerçek veritabanı yoktur. */
const dir = mkdtempSync(path.join(tmpdir(), 'konum-'));
const slugOf = (r) => r.slug;
let server;
let url;
let db; // tablo → satırlar (id atanmış)
let writes; // [{ table, columns, rows }]

before(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const table = u.pathname.split('/').pop();
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.method === 'POST') {
        const rows = JSON.parse(body);
        writes.push({ table, columns: (u.searchParams.get('columns') ?? '').replaceAll('"', '').split(',').filter(Boolean), rows });
        for (const r of rows) (db[table] ??= []).push({ id: `${table}-${db[table]?.length ?? 0}`, ...r });
        res.writeHead(201).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(db[table] ?? []));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  db = {};
  writes = [];
});

async function run(csv, ...args) {
  const file = path.join(dir, 'k.csv');
  writeFileSync(file, csv);
  const child = spawn(process.execPath, ['scripts/import-locations.mjs', `--file=${file}`, ...args], {
    env: { PATH: process.env.PATH, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'yerel-sahte' },
  });
  let out = '';
  child.stdout.on('data', (c) => (out += c));
  child.stderr.on('data', (c) => (out += c));
  const code = await new Promise((r) => child.on('close', r));
  return { code, out };
}
const HEAD = 'il;ilce;mahalle;il_kodu;ilce_kodu;mahalle_kodu;enlem;boylam\n';

describe('konum içe aktarma', () => {
  test('IL-01 kodu ya da koordinatı olmayan satır, aynı istekteki sütunla boş yazılmaz (kayıtlı değer korunur)', async () => {
    const r = await run(
      `${HEAD}Ankara;Etimesgut;Elvankent;06;0601;m1;39.9472;32.6231\nAnkara;Etimesgut;Bağlıca;06;;;;\nKonya;Selçuklu;Yazır;;;;;\n`,
      '--apply',
    );
    assert.equal(r.code, 0, r.out);
    for (const w of writes) {
      const sent = new Set(w.columns.length ? w.columns : w.rows.flatMap(Object.keys));
      for (const row of w.rows) for (const c of sent) assert.ok(row[c] !== undefined, `${w.table}: ${slugOf(row)} satırında "${c}" yok, veritabanına boş yazılır`);
    }
    const all = (t) => writes.filter((w) => w.table === t).flatMap((w) => w.rows).map(slugOf).sort();
    assert.deepEqual(all('cities'), ['ankara', 'konya']);
    assert.deepEqual(all('districts'), ['etimesgut', 'selcuklu']);
    assert.deepEqual(all('neighborhoods'), ['baglica', 'elvankent', 'yazir']);
  });

  test('IL-02 mahallesi boş satır ilçeyi, ilçesi de boş satır yalnız ili ekler', async () => {
    const r = await run(`${HEAD}Adana;;;01;;;;\nAnkara;Etimesgut;;06;;;39.95;32.66\n`, '--apply');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /CSV: 2 il, 1 ilçe, 0 mahalle/);
    assert.deepEqual(writes.filter((w) => w.table === 'districts').flatMap((w) => w.rows).map(({ slug, latitude, longitude }) => ({ slug, latitude, longitude })), [
      { slug: 'etimesgut', latitude: 39.95, longitude: 32.66 },
    ]);
    assert.equal(writes.some((w) => w.table === 'neighborhoods'), false);
  });

  test('IL-03 ilçesi yazılmamış mahalle ve ülke dışı koordinat reddedilir; kuru çalıştırma yazmaz', async () => {
    const r = await run(`${HEAD}Ankara;;Elvankent;06;;;;\nAnkara;Etimesgut;Elvankent;06;;;10;10\n`);
    assert.equal(r.code, 2);
    assert.match(r.out, /2 hatalı satır/);
    assert.equal(writes.length, 0);
  });

  test('IL-05 sayı olmayan koordinat satırı reddedilir; kayıtlı koordinat boş değerle silinmez', async () => {
    const r = await run(`${HEAD}Ankara;Etimesgut;Elvankent;06;;;-;yok\n`, '--apply');
    assert.match(r.out, /1 hatalı satır/);
    assert.match(r.out, /koordinat sayı değil/);
    assert.equal(writes.flatMap((w) => w.rows).some((x) => 'latitude' in x && x.latitude === null), false);
  });

  test('IL-06 adres_adi verilen mahalle var olan adrese yazılır, yinelenen kayıt oluşmaz', async () => {
    const r = await run(`${HEAD.trim()};adres_adi\nAnkara;Etimesgut;Ahi Mesut;06;;;;;ahimesut\nAnkara;Etimesgut;Elvan;06;;;;;\n`, '--apply');
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(writes.filter((w) => w.table === 'neighborhoods').flatMap((w) => w.rows).map(({ name, slug }) => [name, slug]), [['Ahi Mesut', 'ahimesut'], ['Elvan', 'elvan']]);
  });

  test('IL-07 aynı ilçede ayrılamayan iki ad yazılmaz; tür ve belediyeyle ayrılanlar ayrı kayıttır', async () => {
    const r = await run('il;ilce;mahalle;tur;belediye\nAdıyaman;Besni;Yeni;mahalle;Besni\nAdıyaman;Besni;Yeni;mahalle;Besni\nAdıyaman;Besni;Ova;köy;\nAdıyaman;Besni;Ova;mahalle;Besni\nAdıyaman;Besni;100.Yıl;mezra;\n', '--apply');
    assert.match(r.out, /yinelenen ad: adiyaman\/besni\/yeni-besni \(2\)/);
    assert.match(r.out, /tür mahalle, köy ya da semt/);
    assert.deepEqual(writes.filter((w) => w.table === 'neighborhoods').flatMap((w) => w.rows).map(({ name, slug, kind }) => [name, slug, kind]).sort((a, b) => a[0].length - b[0].length), [['Ova', 'ova-koy', 'koy'], ['Ova (Besni)', 'ova-besni', undefined]]);
  });

  test('IL-04 hazır il ve ilçe dosyası hatasız okunur: 81 il, 973 ilçe; lisans metni yanında', async () => {
    const csv = readFileSync('supabase/data/konum/il_ilce.csv', 'utf8');
    const r = await run(csv);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /CSV: 81 il, 973 ilçe, 0 mahalle\n/);
    assert.match(readFileSync('supabase/data/konum/UNICODE-LICENSE.txt', 'utf8'), /UNICODE LICENSE V3/i);
  });
});
