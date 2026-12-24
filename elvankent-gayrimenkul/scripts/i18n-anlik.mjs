#!/usr/bin/env node
/**
 * Türkçe çıktı birebir aynı mı? HTML anlık görüntüsü alma ve karşılaştırma. Yalnız GET yapar, yalnız yerel adrese gider.
 *
 *   node scripts/i18n-anlik.mjs karsilastir --once http://127.0.0.1:4101 --sonra http://127.0.0.1:4102 --host ofis.localhost [--yollar yollar.txt] [--cikti klasör]
 *   node scripts/i18n-anlik.mjs kaydet      --once http://127.0.0.1:4101 --host ofis.localhost --cikti klasör
 *   node scripts/i18n-anlik.mjs dosya       --eski klasör --yeni klasör
 *
 * ÖNERİLEN YOL "karsilastir": aynı veritabanına bağlı İKİ üretim derlemesi (önce / sonra) aynı anda çalışır. Her sayfa
 * önce(1) → sonra → önce(2) sırasıyla istenir. önce(1) ile önce(2) arasındaki satır farkı doğal oynaklıktır (saat,
 * sayaç) ve raporda "oynak" yazılır; oynak satır sayısı --oynak-sinir'ı (varsayılan 5) aşarsa sayfa KANIT SAYILMAZ, hata verir.
 *
 * Dört şey karşılaştırılır: durum kodu + seçili başlıklar · <head> etiketleri · gövde HTML'i (öznitelikler dahil) · görünen metin.
 * OG görselleri ve simgeler bayt özetiyle. Panel için --cerez "ad=değer; …" (yerel kurgusal oturum; değer rapora yazılmaz).
 *
 * --host verilirse Host başlığı gönderilir (kiracı çözümü). --en-kapali: /en yollarının 404 olduğu da doğrulanır.
 * --rsc: akış (flight) verisi de karşılaştırılır; modül numaraları değiştiği için varsayılan kapalıdır, yalnız boyutu yazılır.
 */
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [cmd, ...rest] = process.argv.slice(2);
const flag = (n, d) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : d);
const has = (n) => rest.includes(`--${n}`);

// Sabit yollar; ilan/blog/bölge ayrıntıları ve bölge listeleri sitenin kendi haritasından eklenir (tür başına en çok 3)
const PATHS = [
  '/', '/ilanlar', '/satilik', '/kiralik', '/konut', '/ticari', '/arsa', '/satilik-daire', '/kiralik-daire',
  '/ilanlar?oda=3-1', '/ilanlar?sirala=fiyat-artan', '/ilanlar?min=1&max=2', '/satilik?sayfa=2',
  '/hakkimizda', '/hizmetlerimiz', '/iletisim', '/degerleme', '/bolgeler', '/blog', '/favoriler', '/karsilastir', '/s',
  '/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari',
  '/robots.txt', '/sitemap.xml', '/manifest.webmanifest', '/og', '/site-icon', '/site-icon/apple',
  '/olmayan-sayfa', '/olmayan/cok/parcali', '/ilan/olmayan-ilan',
];
const EN_PATHS = ['/en', '/en/iletisim', '/en/satilik', '/en/ilan/olmayan', '/en/favoriler', '/en/bolgeler', '/en/kvkk', '/en/s'];
const HEADERS = ['content-type', 'cache-control', 'x-robots-tag', 'referrer-policy', 'location', 'strict-transport-security'];

function get(base, p) {
  const u = new URL(p, base);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw new Error('Yalnız yerel adres kullanılabilir (canlı siteye istek yok).');
  return new Promise((ok, fail) => {
    const headers = { 'user-agent': 'anlik-goruntu', 'accept-language': 'tr' };
    if (flag('host')) headers.host = flag('host');
    if (flag('cerez')) headers.cookie = flag('cerez');
    const req = request(u, { headers }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c)).on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.setTimeout(60_000, () => req.destroy(new Error(`zaman aşımı: ${p}`)));
    req.on('error', fail).end();
  });
}

/** React useId değerleri ağaç konumuna bağlıdır: ilk görülme sırasına göre numaralanır (eşleşme ilişkisi korunur) */
function stableIds(html) {
  const seen = new Map();
  // useId'den türetilen kimlikler de (ör. form alanı: lfR2r5fiumbrivb-phone) aynı sayılır
  return html.replace(/(?<=["\s])[a-z]{2}R[0-9a-z]{4,}(?=-)|(?:«|_|:)[rR]_?[0-9a-zA-Z]*(?:H[0-9a-z]+)?(?:»|_|:)|radix-[\w:«»]+/g, (m) => {
    if (!seen.has(m)) seen.set(m, `kimlik${seen.size + 1}`);
    return seen.get(m);
  });
}

function normalize(html, base) {
  const flight = [...html.matchAll(/<script[^>]*>self\.__next_f[\s\S]*?<\/script>/g)].reduce((n, m) => n + m[0].length, 0);
  let s = html;
  // JSON-LD içerik sayılır ve kalır; öteki betiklerin (akış, hidrasyon) içeriği atılır
  s = s.replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/g, has('rsc') ? (m) => m : '');
  s = s.replace(/<link\b[^>]*(?:rel="(?:preload|modulepreload)"[^>]*as="script"|as="script"[^>]*rel="preload")[^>]*>/g, '');
  s = s.replaceAll(new URL(base).host, 'YEREL');
  s = s.replace(/\/_next\/static\/[\w./~-]+/g, (m) => `/_next/static/*${path.extname(m)}`).replace(/([?&](?:amp;)?dpl=)[\w-]+/g, '$1*');
  s = s.replace(/(name="\$ACTION_[^"]*"|\$ACTION_[\w:]+)/g, '$ACTION').replace(/(\$ACTION[^>]*value=")[^"]*/g, '$1*');
  s = s.replace(/<!--.*?-->/gs, '').replace(/\s(?:nonce|data-dpl-id)="[^"]*"/g, '');
  s = stableIds(s);
  const split = (x) => x.replace(/></g, '>\n<').split('\n').map((l) => l.trim()).filter(Boolean);
  const head = split(/<head[^>]*>([\s\S]*?)<\/head>/.exec(s)?.[1] ?? '').sort(); // sıra etkisiz: önyükleme yer değiştirebilir
  const bodyHtml = s.replace(/<head[^>]*>[\s\S]*?<\/head>/, '');
  const text = bodyHtml.replace(/<(style|script)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // notFound() atan sayfada Next gövdeyi sunucuda boş verir (<html id="__next_error__">); metin yalnız akıştadır
  if (html.includes('id="__next_error__"')) {
    const raw = [...html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)].map((m) => { try { return JSON.parse(m[1])[1] ?? ''; } catch { return ''; } }).join('');
    for (const m of raw.matchAll(/"(?:children|title|description|aria-label|placeholder|alt|content)":"((?:[^"\\]|\\.)+)"/g)) if (!/^\$[L@]?[0-9a-f]+$/.test(m[1])) text.push(`akış: ${m[1]}`);
  }
  return { head, body: split(bodyHtml), text, flight };
}

function shape(res, base) {
  const headers = Object.fromEntries(HEADERS.filter((h) => res.headers[h]).map((h) => [h, String(res.headers[h]).replaceAll(new URL(base).host, 'YEREL')]));
  const type = res.headers['content-type'] ?? '';
  const out = { status: res.status, headers, bytes: res.body.length };
  if (type.includes('text/html')) return { ...out, ...normalize(res.body.toString('utf8'), base) };
  if (/text|json|xml|svg/.test(type)) return { ...out, body: res.body.toString('utf8').replaceAll(new URL(base).host, 'YEREL').split('\n') };
  return { ...out, body: [createHash('sha256').update(res.body).digest('hex')] };
}

/** Çoklu küme farkı + sıra denetimi: aynı satırlar yer değiştirdiyse de fark sayılır */
function diff(a = [], b = []) {
  const count = (l) => l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
  const [ca, cb] = [count(a), count(b)];
  const gone = [...ca].filter(([k, n]) => n > (cb.get(k) ?? 0)).map(([k]) => k);
  const added = [...cb].filter(([k, n]) => n > (ca.get(k) ?? 0)).map(([k]) => k);
  const order = !gone.length && !added.length && a.some((x, i) => x !== b[i]) ? a.findIndex((x, i) => x !== b[i]) : -1;
  return { gone, added, order };
}

function compare(once, sonra, once2) {
  const problems = [];
  let noise = 0;
  if (once.status !== sonra.status) problems.push(`durum ${once.status} → ${sonra.status}`);
  if (JSON.stringify(once.headers) !== JSON.stringify(sonra.headers)) problems.push(`başlık ${JSON.stringify(once.headers)} → ${JSON.stringify(sonra.headers)}`);
  for (const part of ['head', 'body', 'text']) {
    const own = once2 ? diff(once[part], once2[part]) : { gone: [], added: [] };
    const volatile = new Set([...own.gone, ...own.added]);
    noise = Math.max(noise, volatile.size);
    const d = diff(once[part], sonra[part]);
    const gone = d.gone.filter((x) => !volatile.has(x));
    // Oynak satırın "sonra"daki karşılığı yeni bir değerdir: kaybolan oynak satır kadar eklenen satır düşülür
    const extra = d.added.slice(0, Math.max(0, d.added.length - (d.gone.length - gone.length)));
    for (const x of gone.slice(0, 8)) problems.push(`${part} − ${x.slice(0, 220)}`);
    for (const x of extra.slice(0, 8)) problems.push(`${part} + ${x.slice(0, 220)}`);
    if (d.order >= 0) problems.push(`${part} sıra değişti (satır ${d.order + 1})`);
  }
  return { problems, noise };
}

const key = (p) => encodeURIComponent(p).slice(0, 180);
async function pathList(base) {
  if (flag('yollar')) return readFileSync(flag('yollar'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const map = (await get(base, '/sitemap.xml')).body.toString('utf8');
  const found = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1].replaceAll('&amp;', '&')).pathname);
  const pick = (re, n = 3) => found.filter((p) => re.test(p)).slice(0, n);
  const listing = pick(/^\/ilan\//);
  if (!listing.length) console.warn('UYARI: site haritasında ilan yok; ilan ayrıntısı sınanmıyor. --yollar ile verin.');
  return [...new Set([...PATHS, ...listing, ...listing.slice(0, 1).map((p) => `${p}/og`), ...pick(/^\/blog\/./), ...pick(/^\/bolgeler\/./), ...pick(/^\/[a-z]+-[a-z-]+$/)])];
}

const out = flag('cikti');
const write = (dir, p, s) => {
  if (!out) return;
  mkdirSync(path.join(out, dir), { recursive: true });
  writeFileSync(path.join(out, dir, `${key(p)}.json`), JSON.stringify({ path: p, ...s }, null, 1));
};

let failed = 0;
const report = (p, r, a, b) => {
  const limit = Number(flag('oynak-sinir', 5));
  const bad = r.problems.length > 0 || r.noise > limit;
  if (bad) failed++;
  const size = a.flight !== undefined && b.flight !== undefined ? `  html ${a.bytes}→${b.bytes} B, akış ${a.flight}→${b.flight} B` : '';
  console.log(`${bad ? 'FARK' : 'aynı'}  ${p}${r.noise ? `  (oynak ${r.noise})` : ''}${size}`);
  if (r.noise > limit) console.log(`      oynak satır sınırı aşıldı (${r.noise} > ${limit}): bu sayfa kanıt sayılmaz`);
  for (const x of r.problems) console.log(`      ${x}`);
};

if (cmd === 'karsilastir') {
  const [once, sonra] = [flag('once'), flag('sonra')];
  const paths = await pathList(once);
  for (const p of paths) {
    const a = shape(await get(once, p), once);
    const b = shape(await get(sonra, p), sonra);
    const a2 = shape(await get(once, p), once);
    write('once', p, a);
    write('sonra', p, b);
    report(p, compare(a, b, a2), a, b);
  }
  if (has('en-kapali')) {
    for (const p of EN_PATHS) {
      const [a, b] = [await get(once, p), await get(sonra, p)];
      const ok = b.status === 404 && a.status === b.status;
      if (!ok) failed++;
      console.log(`${ok ? 'aynı' : 'FARK'}  ${p}  ${a.status} → ${b.status} (404 beklenir)`);
    }
  }
  console.log(`\n${paths.length} yol, ${failed} farklı.`);
} else if (cmd === 'kaydet') {
  if (!out) throw new Error('--cikti gerekli');
  for (const p of await pathList(flag('once'))) write('.', p, shape(await get(flag('once'), p), flag('once')));
} else if (cmd === 'dosya') {
  const [eski, yeni] = [flag('eski'), flag('yeni')];
  for (const f of readdirSync(eski).filter((x) => x.endsWith('.json'))) {
    const a = JSON.parse(readFileSync(path.join(eski, f), 'utf8'));
    if (!existsSync(path.join(yeni, f))) {
      failed++;
      console.log(`FARK  ${a.path}  yeni kayıtta yok`);
      continue;
    }
    const b = JSON.parse(readFileSync(path.join(yeni, f), 'utf8'));
    report(a.path, compare(a, b, null), a, b);
  }
} else {
  console.error('Kullanım: karsilastir | kaydet | dosya (ayrıntı dosya başında)');
  process.exit(2);
}
process.exitCode = failed ? 1 : 0;
