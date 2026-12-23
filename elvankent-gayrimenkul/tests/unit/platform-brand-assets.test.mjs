/**
 * K-15/K-16 — KARAYS platform markası: görünen ad, onaylı görsel paketi ve dosya yolları.
 *
 * Görünen platform adı KARAYS'tır (eski adı KARAY). /karay rotası, KARAY_HOSTS ve kod adları
 * teknik kimliktir ve değişmez; ancak kullanıcıya görünen metinlerde eski ad kalmamalıdır.
 *
 * Görseller onaylı KARAYS paketindendir (KARAYS_Orijinal_Gorsel_Paketi, VARLIK_LISTESI.json):
 *  - Depodaki her paket dosyası paketteki özgün dosyayla bayt bayt aynıdır (SHA-256): logo yeniden
 *    çizilmez, sıkıştırılmaz, oranı ve renkleri değişmez. TEK istisna KARO-hareketli.webp: özgün animasyonun
 *    gösterim boyutuna küçültülmüş türevidir (DERIVED_FILES; kare sayısı, süre, döngü ve oran korunur).
 *  - Sabit adresle istenen simgeler proxy'nin rota olarak yakaladığı yollarda tutulmaz (K-15: /platform
 *    altındaki logo ve simgeler oturumsuz ziyaretçide giriş sayfasına yönleniyordu) ve uzantıları proxy'nin
 *    statik dosya olarak geçirdiği uzantılardandır.
 *  - Paylaşım görseli /karay altındadır (yalnızca KARAYS sayfasının açıldığı adreslerde sunulur).
 *  - Eski KARAY görselleri kaldırılmıştır; kaynakta onlara başvuru kalmaz.
 *  - Maskotlar ve platform logosu kiracı (emlak ofisi) sitesi ve ofis paneli kodundan içe aktarılmaz.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

const ROOT = new URL('../..', import.meta.url).pathname;
const matcher = (() => {
  const src = readFileSync(path.join(ROOT, 'src/proxy.ts'), 'utf8');
  return src.slice(src.indexOf('matcher:'));
})();
/** '/önek/:path*' girişleri: bu öneklerdeki istekler dosya uzantısıyla bitse de proxy'den geçer */
const PREFIXES = [...matcher.matchAll(/'(\/[a-z-]+)\/:path\*'/g)].map((m) => m[1]);
/** İlk girişin hariç tuttuğu uzantılar: bunlarla biten diğer yollar proxy'ye hiç uğramaz */
const STATIC = new RegExp(`\\.(?:${matcher.match(/\\\\\.\(\?:([a-z0-9?|]+)\)\$/)?.[1]})$`);
const ICONS = Object.values(PLATFORM_BRAND.icons);
const sha256 = (file) => createHash('sha256').update(readFileSync(path.join(ROOT, file))).digest('hex');

/** Depodaki dosya → paketteki karşılığı ve VARLIK_LISTESI.json'daki SHA-256 */
const PACKAGE_FILES = {
  'src/platform/branding/assets/karays-logo-yatay.webp': ['01_LOGOLAR/karays-logo-yatay.webp', '3e172a7ecbd2a02a1e7f11b84b344f99ffda690ae735c76ffeff85ad1d7dacdf'],
  'src/platform/branding/assets/karays-amblem.webp': ['01_LOGOLAR/karays-amblem.webp', 'e22a0789be25eb7903d68bf1f9df7b0ebfcf148641c92171ab4ba90c392cf761'],
  'src/platform/branding/assets/karo/KARO-durus.png': ['02_ANA_MASKOT_KARO/KARO-durus.png', '55018528ca177fb61f4526bc9fc41ea183303dfd89dfec8a0c3b7cf07b152bc9'],
  'src/platform/branding/assets/karays-helper/karays-yardimci-maskot.png': ['03_YARDIMCI_MASKOT/karays-yardimci-maskot.png', '0eecb942934cad6773efbec0b0df069726fa66650ef603bb74e111f28239c5d9'],
  'public/brand/karays/favicon.ico': ['01_LOGOLAR/favicon.ico', '9d885aee4b800fd18677aebbc8a7450b2e7de2eddb00d8a4b4e741e11b1c0ee3'],
  'public/brand/karays/karays-icon-180.png': ['01_LOGOLAR/karays-icon-180.png', '186f5f4fe4dbb732640be0c3837f35363597a045915ce189586dcbc9033596bb'],
  'public/brand/karays/karays-icon-192.png': ['01_LOGOLAR/karays-icon-192.png', '3cebc610fd4102084563ecd293d012f634a1e96a016d8eb9c57e22202a50edb6'],
  'public/brand/karays/karays-icon-512.png': ['01_LOGOLAR/karays-icon-512.png', '73f873452b29fc3b680231efe220217975682a3a07740e2c716ba7d6de225623'],
};

/** Paket dosyasından türetilen dosya → [paketteki özgün dosya, özgünün SHA-256'sı, türevin SHA-256'sı] (docs/PLATFORM_VE_KIRACI.md) */
const DERIVED_FILES = {
  'src/platform/branding/assets/karo/KARO-hareketli.webp': [
    '04_KARO_ANIMASYON/KARO-hareketli.webp',
    '819c1ff4c701d86521ade8043744008e5b442966c34fe18b22efe78d72d1d720',
    '841d3a0aad5dc172b18a3beeb6260dc8cf6183597366ff89df7f9d9b8f3a453f',
  ],
};

/** Hareketli WebP: tuval, saydamlık, döngü sayısı (0 = sürekli) ve kare süreleri (RIFF: VP8X, ANIM, ANMF) */
function webpAnimation(file) {
  const b = readFileSync(path.join(ROOT, file));
  const out = { frames: [] };
  for (let i = 12; i < b.length; ) {
    const id = b.toString('latin1', i, i + 4);
    const size = b.readUInt32LE(i + 4);
    if (id === 'VP8X') Object.assign(out, { alpha: Boolean(b[i + 8] & 0x10), width: b.readUIntLE(i + 12, 3) + 1, height: b.readUIntLE(i + 15, 3) + 1 });
    if (id === 'ANIM') out.loop = b.readUInt16LE(i + 12);
    if (id === 'ANMF') out.frames.push(b.readUIntLE(i + 20, 3));
    i += 8 + size + (size & 1);
  }
  return out;
}

/** PNG genişlik × yükseklik (IHDR) */
function pngSize(file) {
  const b = readFileSync(path.join(ROOT, file));
  assert.equal(b.toString('latin1', 1, 4), 'PNG', `${file}: PNG değil`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

function sources(dir, ext = /\.(ts|tsx)$/) {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? sources(p, ext) : ext.test(e.name) ? [p] : [];
  });
}

describe('Platform marka dosyaları (K-15/K-16)', () => {
  test('proxy matcher okunur', () => {
    for (const p of ['/platform', '/admin', '/api', '/karay', '/t', '/site-onizleme']) assert.ok(PREFIXES.includes(p), p);
    for (const f of ['a.svg', 'a.png', 'a.ico', 'a.webp', 'a.webm', 'a.mp4', 'a.vtt']) assert.match(f, STATIC);
  });

  test('depodaki paket dosyaları onaylı paketle bayt bayt aynıdır (VARLIK_LISTESI.json SHA-256)', () => {
    for (const [file, [origin, hash]] of Object.entries(PACKAGE_FILES)) assert.equal(sha256(file), hash, `${file} ↔ ${origin}`);
  });

  test('KARO animasyonu: sabitlenmiş türev; 90 kare, 3 sn, sürekli döngü, saydam, gösterim boyutunun 2 katı (150 → 300 px)', () => {
    for (const [file, [origin, , hash]] of Object.entries(DERIVED_FILES)) assert.equal(sha256(file), hash, `${file} ← ${origin}`);
    const a = webpAnimation('src/platform/branding/assets/karo/KARO-hareketli.webp');
    assert.deepEqual([a.width, a.height, a.alpha, a.loop, a.frames.length, a.frames.reduce((x, y) => x + y, 0)], [300, 400, true, 0, 90, 3000]);
  });

  test('simgeler public/brand/karays/ altında, proxy önekleri dışında ve statik uzantılı', () => {
    assert.equal(ICONS.length, 4);
    for (const a of ICONS) {
      assert.ok(a.startsWith('/brand/karays/'), a);
      assert.ok(existsSync(path.join(ROOT, 'public', a)), a);
      assert.ok(Object.hasOwn(PACKAGE_FILES, `public${a}`), `${a}: paket dosyası`);
      for (const p of PREFIXES) assert.ok(!a.startsWith(`${p}/`), `${a} → ${p} rotası`);
      assert.match(a, STATIC, `${a}: uzantı proxy'den geçer`);
    }
    assert.deepEqual(pngSize(`public${PLATFORM_BRAND.icons.apple}`), [180, 180]);
    assert.deepEqual(pngSize(`public${PLATFORM_BRAND.icons.png}`), [192, 192]);
    assert.deepEqual(pngSize(`public${PLATFORM_BRAND.icons.app}`), [512, 512]);
  });

  test('paylaşım görseli /karay altında, 1200 × 630 PNG', () => {
    const { url, width, height } = PLATFORM_BRAND.ogImage;
    assert.ok(url.startsWith('/karay/') && url.endsWith('.png'), url);
    assert.deepEqual(pngSize(`public${url}`), [width, height]);
    assert.deepEqual([width, height], [1200, 630]);
  });

  test('tanıtım videosu: public/brand/karays/video/ altında, proxy önekleri dışında, statik uzantılı ve boyut bütçesinde', () => {
    const { mp4, poster, captions, width, height } = PLATFORM_BRAND.video;
    assert.deepEqual([width, height], [1920, 1080]);
    const read = (a) => readFileSync(path.join(ROOT, 'public', a));
    for (const a of [mp4, poster, captions]) {
      assert.ok(a.startsWith('/brand/karays/video/'), a);
      assert.ok(existsSync(path.join(ROOT, 'public', a)), a);
      for (const p of PREFIXES) assert.ok(!a.startsWith(`${p}/`), `${a} → ${p} rotası`);
      assert.match(a, STATIC, `${a}: uzantı proxy'den geçer`);
    }
    // Biçim imzaları: MP4 (ftyp), WebP (RIFF....WEBP)
    assert.equal(read(mp4).toString('latin1', 4, 8), 'ftyp', 'MP4 değil');
    const p = read(poster);
    assert.equal(p.toString('latin1', 0, 4) + p.toString('latin1', 8, 12), 'RIFFWEBP', 'WebP değil');
    // Boyut bütçesi: video ≤ 9 MB, poster ≤ 150 KB
    assert.ok(read(mp4).length <= 9 * 1024 * 1024, 'mp4 > 9 MB');
    assert.ok(p.length <= 150 * 1024, 'poster > 150 KB');
    // Türkçe altyazı: geçerli WebVTT, sıralı zamanlar, eski marka adı yok
    const vtt = read(captions).toString('utf8');
    assert.ok(vtt.startsWith('WEBVTT'), 'WEBVTT başlığı yok');
    const times = [...vtt.matchAll(/(\d\d):(\d\d):(\d\d\.\d{3}) --> (\d\d):(\d\d):(\d\d\.\d{3})/g)].map((m) => [+m[1] * 3600 + +m[2] * 60 + +m[3], +m[4] * 3600 + +m[5] * 60 + +m[6]]);
    assert.ok(times.length >= 5, 'altyazı satırı az');
    for (const [i, [a, b]] of times.entries()) {
      assert.ok(a < b, `satır ${i + 1}: başlangıç < bitiş`);
      if (i) assert.ok(a >= times[i - 1][1] - 0.001, `satır ${i + 1}: çakışma`);
    }
    assert.ok(times.at(-1)[1] <= 135, 'video 2 dk 15 sn süresini aşmamalı');
    assert.match(vtt, /KARAYS/);
    assert.doesNotMatch(vtt, /\bKARAY(?![A-Za-zÇĞİÖŞÜçğıöşü])/);
    assert.doesNotMatch(vtt, /Elvankent/i, 'altyazıda kiracı adı yok');
  });

  test('eski KARAY görselleri kaldırıldı; kaynakta onlara başvuru yok', () => {
    for (const old of ['public/brand/karay', 'public/platform', 'public/karay/og-karay.png']) assert.equal(existsSync(path.join(ROOT, old)), false, old);
    const OLD = /\/brand\/karay\/|og-karay\.png|karay-logo-yatay|uygulama-ikonu-|favicon\.svg/;
    const hits = sources('src').filter((f) => OLD.test(readFileSync(path.join(ROOT, f), 'utf8')));
    assert.deepEqual(hits, []);
  });

  test('maskotlar ve platform logosu kiracı sitesi ve ofis paneli kodundan içe aktarılmaz', () => {
    const PLATFORM_IMAGES = /@\/components\/brand\/(karo-mascot|helper-mascot|platform-wordmark)|@\/platform\/branding\/assets\//;
    const tenant = ['src/app/t', 'src/app/admin', 'src/components/admin', 'src/components/layout', 'src/components/home', 'src/components/property', 'src/components/site', 'src/components/patterns'];
    const hits = tenant.flatMap((d) => sources(d)).filter((f) => PLATFORM_IMAGES.test(readFileSync(path.join(ROOT, f), 'utf8')));
    assert.deepEqual(hits, []);
  });
});

/** Yorumlar ayıklanmış kaynak: blok/JSX yorumları ve satır yorumları (https:// gibi adresler korunur) */
function code(file) {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[\s;{}(])\/\/.*$/gm, '$1');
}

describe('Görünen marka adı (K-15)', () => {
  test('platform adı KARAYS', () => {
    assert.equal(PLATFORM_BRAND.name, 'KARAYS');
  });

  test('kaynakta görünen metin olarak eski ad (KARAY) kalmadı', () => {
    // Kelime sınırı: KARAYS, KARAY_HOSTS, KarayHeader gibi tanımlayıcılar eşleşmez
    const OLD = /\bKARAY\b(?!_)|\bKaray\b/;
    const hits = sources('src')
      .map((f) => [f, code(path.join(ROOT, f)).split('\n').find((l) => OLD.test(l))])
      .filter(([, line]) => line)
      .map(([f, line]) => `${f}: ${line.trim().slice(0, 120)}`);
    assert.deepEqual(hits, []);
  });
});
