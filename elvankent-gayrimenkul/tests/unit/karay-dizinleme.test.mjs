/**
 * KARAY ana alan adının dizinlenmesi (X-Robots-Tag · meta robots · robots.txt · site haritası · canonical).
 * Sorun: SITE_ENV≠production iken next.config.ts başlığı gelen yola (/) bakıyordu, proxy isteği sonradan /karay'a
 * yeniden yazdığından KARAY istisnası tutmuyor, karays.com yanıtı noindex çıkıyordu. Karar artık host'a göre proxy'de verilir.
 * Burada GERÇEK proxy (src/proxy.ts) ve GERÇEK next.config.ts headers() çalıştırılır; veritabanı gerekmez.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, register } from 'node:module';
import { karayHostConfigFromEnv } from '../../src/platform/tenant/host.ts';
import { ROBOTS_NOINDEX, karayHostsBuildWarning, robotsStaticHeaderRules, robotsTagForHost } from '../../src/platform/tenant/robots-tag.ts';
import { STATIC_ASSET_PATHS } from '../../src/platform/tenant/hsts.ts';
import { karayIndexableHere } from '../../src/modules/karay/site.ts';

// Gerçek src/proxy.ts'i yüklemek için: 'next/server', 'next/headers' (uzantısız) ESM çözümlemesinde next/server.js'e eşlenir (yalnız bu test dosyası)
register(
  'data:text/javascript,' +
    encodeURIComponent("export async function resolve(s, c, n) { return n(/^next\\/(server|headers|cache)$/.test(s) ? s + '.js' : s, c); }"),
  import.meta.url,
);
const { NextRequest } = await import('next/server.js');

const require = createRequire(import.meta.url);
const { getPathMatch } = require('next/dist/shared/lib/router/utils/path-match');

const KARAY_HOSTS = 'karays.com,www.karays.com';
const cfg = karayHostConfigFromEnv({ KARAY_HOSTS });
const plain = karayHostConfigFromEnv({});
const OFIS = ['ofis.example.test', 'ofis1.karayapp.test', 'ornek-gayrimenkul.example'];
const BENZER = ['karays.com.evil.test', 'xkarays.com', 'karays.com.tr', 'evilkarays.com', 'karays.co', 'sub.karays.com', 'karays.com.evil.test:443', 'karays.com@evil.test', 'karays.com,evil.test', 'karays.com evil.test'];
const VERCEL = ['karays-abc123.vercel.app', 'KARAYS.vercel.app', 'karays.com.vercel.app'];

const withEnv = async (env, fn) => {
  const prev = {};
  for (const k of Object.keys(env)) {
    prev[k] = process.env[k];
    if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
  }
  try {
    return await fn();
  } finally {
    for (const k of Object.keys(env)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
};

describe('robotsTagForHost (saf karar)', () => {
  test('production dışı: KARAY_HOSTS adlarında başlık yok (büyük harf, port, sondaki nokta dahil)', () => {
    for (const h of ['karays.com', 'www.karays.com', 'KARAYS.COM', 'karays.com:443', 'karays.com.', 'WWW.Karays.com:3000']) assert.equal(robotsTagForHost(h, cfg, false), null, h);
  });
  test('production dışı: ofis, vercel.app, yerel, boş ve KARAY_HOSTS’a benzeyen adlar noindex', () => {
    for (const h of [...OFIS, ...BENZER, ...VERCEL, 'localhost:3000', '127.0.0.1', '', null, undefined]) assert.equal(robotsTagForHost(h, cfg, false), ROBOTS_NOINDEX, String(h));
  });
  test('KARAY_HOSTS tanımsızken hiçbir ad istisna olmaz', () => {
    for (const h of ['karays.com', 'localhost', 'x.vercel.app']) assert.equal(robotsTagForHost(h, plain, false), ROBOTS_NOINDEX, h);
  });
  test('production: hiçbir adda başlık eklenmez (dizinlemeyi sayfa/site ayarı belirler)', () => {
    for (const h of ['karays.com', ...OFIS, ...VERCEL]) assert.equal(robotsTagForHost(h, cfg, true), null, h);
  });
});

describe('statik dosya kuralı (proxy’nin atladığı yollar)', () => {
  const hostMatches = (pattern, host) => new RegExp(`^${pattern}$`).test(host.split(':', 1)[0].toLowerCase());
  const staticTag = (host, config) => {
    let tag = null;
    for (const rule of robotsStaticHeaderRules('/x', config)) {
      const missing = (rule.missing ?? []).some((m) => hostMatches(m.value, host));
      if (!missing) tag = rule.headers[0].value;
    }
    return tag;
  };
  test('robotsTagForHost ile aynı kararı verir (KARAY_HOSTS tanımlı ve tanımsız)', () => {
    for (const c of [cfg, plain]) {
      for (const h of ['karays.com', 'www.karays.com', ...OFIS, ...BENZER.filter((b) => !/[@, ]/.test(b)), ...VERCEL, 'localhost:3000']) {
        assert.equal(staticTag(h, c), robotsTagForHost(h, c, false), `${h} ${JSON.stringify(c.karayHosts)}`);
      }
    }
  });
  test('alternatifler gruplanmıştır ve nokta kaçışlıdır', () => {
    const [rule] = robotsStaticHeaderRules('/x', cfg);
    assert.equal(rule.missing[0].value, '(?:karays\\.com|www\\.karays\\.com)');
    assert.equal(hostMatches(rule.missing[0].value, 'karaysXcom'), false);
  });
});

describe('next.config.ts headers(): sayfa yollarında host’suz noindex kuralı kalmadı', () => {
  // next.config.ts modül yüklenirken KARAY_HOSTS'u okur (hstsStaticRules): bir kez, KARAY_HOSTS tanımlı yüklenir; SITE_ENV her çağrıda okunur
  let config;
  const load = async (env) => {
    await withEnv({ KARAY_HOSTS }, async () => {
      config ??= (await import('../../next.config.ts')).default;
    });
    return withEnv({ KARAY_HOSTS, ...env }, () => config.headers());
  };
  const noindexRules = (rules) => rules.filter((r) => r.headers.some((h) => h.key === 'X-Robots-Tag'));
  const matches = (rule, path) => getPathMatch(rule.source)(path) !== false;
  test('SITE_ENV=demo: yalnız statik yollar eşleşir; /, /karay, robots.txt, sitemap.xml, ilan sayfaları eşleşmez', async () => {
    const rules = noindexRules(await load({ SITE_ENV: 'demo', KARAY_HOSTS }));
    assert.ok(rules.length >= 1);
    for (const p of ['/', '/karay', '/karay/yasal/kvkk', '/robots.txt', '/sitemap.xml', '/ilan/ornek-3-1', '/satilik', '/admin']) {
      assert.equal(rules.some((r) => matches(r, p)), false, `${p}: sayfa yolunda yapılandırma noindex’i olmamalı (proxy verir)`);
    }
    for (const p of ['/_next/static/chunks/a.js', '/brand/karays/logo.png', '/favicon.ico']) assert.equal(rules.some((r) => matches(r, p)), true, p);
    for (const r of rules) assert.match(r.missing[0].value, /karays\\\.com/, 'KARAY alan adı statik kuraldan hariç');
  });
  test('SITE_ENV=production: noindex kuralı hiç yok', async () => {
    assert.deepEqual(noindexRules(await load({ SITE_ENV: 'production', KARAY_HOSTS })), []);
  });
});

describe('gerçek proxy: host × ortam', () => {
  const ENV_DEMO = { SITE_ENV: 'demo', VERCEL_ENV: undefined, KARAY_HOSTS, PLATFORM_ROOT_DOMAIN: 'karayapp.test', NEXT_PUBLIC_SITE_URL: 'https://varsayilan-ofis.example.test', NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined };
  const call = async (env, host, path, extra = {}) =>
    withEnv(env, async () => {
      const { proxy } = await import(`../../src/proxy.ts?${Math.random()}`);
      const headers = host === null ? { ...extra } : { host, ...extra };
      const res = await proxy(new NextRequest(`https://${host ?? 'x.test'}${path}`, { headers }));
      return { robots: res.headers.get('x-robots-tag'), rewrite: res.headers.get('x-middleware-rewrite'), status: res.status };
    });

  test('KARAY alan adı (production dışı): X-Robots-Tag yok; /, /robots.txt, /sitemap.xml KARAY rotalarına yazılır', async () => {
    for (const host of ['karays.com', 'www.karays.com', 'KARAYS.COM:443']) {
      for (const [path, hedef] of [['/', '/karay'], ['/robots.txt', '/karay/robots.txt'], ['/sitemap.xml', '/karay/sitemap.xml']]) {
        const r = await call(ENV_DEMO, host, path);
        assert.equal(r.robots, null, `${host}${path}: başlık olmamalı`);
        assert.ok(new URL(r.rewrite).pathname === hedef, `${host}${path} → ${r.rewrite}`);
      }
    }
  });
  test('ofis alan adı ve vercel.app (production dışı): noindex, nofollow korunur', async () => {
    for (const host of [...OFIS, ...VERCEL, 'localhost:3000']) {
      for (const path of ['/', '/robots.txt', '/sitemap.xml', '/ilan/x']) {
        const r = await call(ENV_DEMO, host, path);
        assert.equal(r.robots, ROBOTS_NOINDEX, `${host}${path}`);
      }
    }
  });
  test('KARAY_HOSTS’a benzeyen ama listede olmayan adlar açılmaz: noindex', async () => {
    for (const host of ['karays.com.evil.test', 'xkarays.com', 'karays.com.tr', 'sub.karays.com']) {
      const r = await call(ENV_DEMO, host, '/');
      assert.equal(r.robots, ROBOTS_NOINDEX, host);
      assert.ok(!new URL(r.rewrite).pathname.startsWith('/karay'), `${host} KARAY sayfasına yazılmamalı: ${r.rewrite}`);
    }
  });
  test('başlık manipülasyonu istisnayı tetiklemez (X-Forwarded-Host, Forwarded, X-Original-Host, X-Host, X-Tenant-Key)', async () => {
    const hileler = { 'x-forwarded-host': 'karays.com', forwarded: 'host=karays.com', 'x-original-host': 'karays.com', 'x-host': 'karays.com', 'x-forwarded-server': 'karays.com', 'x-tenant-key': 'karays.com' };
    for (const host of [...OFIS, 'karays.com.evil.test', 'abc.vercel.app']) {
      const r = await call(ENV_DEMO, host, '/', hileler);
      assert.equal(r.robots, ROBOTS_NOINDEX, host);
      assert.ok(!new URL(r.rewrite).pathname.startsWith('/karay'), `${host}: ${r.rewrite}`);
    }
  });
  test('ters yön: KARAY hostu başka başlıkla ofise çevrilemez (Host belirleyicidir)', async () => {
    const r = await call(ENV_DEMO, 'karays.com', '/', { 'x-forwarded-host': 'ofis.example.test' });
    assert.equal(r.robots, null);
    assert.equal(new URL(r.rewrite).pathname, '/karay');
  });
  test('Host başlığı yoksa kapalı varsayılan: noindex', async () => {
    const r = await withEnv(ENV_DEMO, async () => {
      const { proxy } = await import(`../../src/proxy.ts?${Math.random()}`);
      return proxy(new NextRequest('https://x.test/', { headers: {} }));
    });
    assert.equal(r.headers.get('x-robots-tag'), ROBOTS_NOINDEX);
  });
  test('production: proxy hiçbir adda başlık eklemez (ofis dizinlemesi sayfa ve site ayarına kalır)', async () => {
    for (const host of ['karays.com', ...OFIS]) {
      const r = await call({ ...ENV_DEMO, SITE_ENV: 'production' }, host, '/');
      assert.equal(r.robots, null, host);
    }
  });
  test('ofis alan adında /karay, /platform 404 ve noindex (yüzey ayrımı bozulmadı)', async () => {
    for (const path of ['/karay', '/platform', '/karay/sitemap.xml']) {
      const r = await call(ENV_DEMO, 'ofis.example.test', path);
      assert.equal(r.status, 404, path);
      assert.equal(r.robots, ROBOTS_NOINDEX, path);
    }
  });
});

describe('KARAY sayfası ortam kararı (meta robots · robots.txt · site haritası)', () => {
  test('KARAY_HOSTS tanımlı: ortamdan bağımsız açılabilir (karar KARAY ayarındadır)', async () => {
    for (const SITE_ENV of ['demo', 'preview', 'development', 'production']) assert.equal(await withEnv({ SITE_ENV, KARAY_HOSTS }, async () => karayIndexableHere()), true, SITE_ENV);
  });
  test('KARAY_HOSTS tanımsız (paylaşılan /karay): yalnız production açılabilir', async () => {
    for (const SITE_ENV of ['demo', 'preview', 'development']) assert.equal(await withEnv({ SITE_ENV, KARAY_HOSTS: undefined, VERCEL_ENV: undefined }, async () => karayIndexableHere()), false, SITE_ENV);
    assert.equal(await withEnv({ SITE_ENV: 'production', KARAY_HOSTS: undefined }, async () => karayIndexableHere()), true);
  });
  test('meta robots, robots.txt ve site haritası aynı kararı ve profile.indexable’ı birlikte kullanır; canonical ve Sitemap KARAY_HOSTS’tan', () => {
    const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    for (const f of ['src/app/karay/layout.tsx', 'src/app/karay/robots.txt/route.ts', 'src/app/karay/sitemap.xml/route.ts']) assert.match(read(f), /profile\.indexable && karayIndexableHere\(\)/, f);
    assert.match(read('src/app/karay/layout.tsx'), /alternates: \{ canonical: base\.path\('\/'\) \}/);
    assert.match(read('src/app/karay/robots.txt/route.ts'), /Sitemap: \$\{base\.origin\}\$\{base\.path\('\/sitemap\.xml'\)\}/);
  });
});

describe('KARAY canonical / Sitemap adresi yalnız KARAY_HOSTS’tan gelir (ofis adresi sızmaz)', () => {
  test('karaySiteUrl: ilk KARAY_HOSTS adı, kökte; NEXT_PUBLIC_SITE_URL (ofis) kullanılmaz', async () => {
    const { karaySiteUrl } = await import('../../src/modules/karay/site.ts');
    const base = await withEnv({ KARAY_HOSTS, NEXT_PUBLIC_SITE_URL: 'https://varsayilan-ofis.example.test' }, () => karaySiteUrl());
    assert.equal(base.origin, 'https://karays.com');
    assert.equal(base.path('/'), '/');
    assert.equal(base.path('/sitemap.xml'), '/sitemap.xml');
  });
});

describe('KARAY robots.txt ve site haritası (gerçek rota işleyicileri; Supabase yapılandırılmamış → varsayılan profil, dizine açık)', () => {
  const NO_DB = { NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, NEXT_PUBLIC_SITE_URL: 'https://varsayilan-ofis.example.test' };
  const run = async (env) =>
    withEnv({ ...NO_DB, ...env }, async () => {
      const robots = await (await import('../../src/app/karay/robots.txt/route.ts')).GET();
      const sitemap = await (await import('../../src/app/karay/sitemap.xml/route.ts')).GET();
      return { robots: await robots.text(), sitemap: await sitemap.text() };
    });
  test('KARAY_HOSTS tanımlı, SITE_ENV=demo (canlıdaki durum): Allow, yalnız karays.com adresleri; ofis adresi sızmaz', async () => {
    const { robots, sitemap } = await run({ SITE_ENV: 'demo', KARAY_HOSTS });
    assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
    assert.match(robots, /Sitemap: https:\/\/karays\.com\/sitemap\.xml\n/);
    assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ['https://karays.com/']);
    for (const text of [robots, sitemap]) assert.doesNotMatch(text, /varsayilan-ofis|ofis\.example|vercel\.app|www\.karays\.com/);
  });
  test('KARAY_HOSTS tanımlı, SITE_ENV=production: aynı çıktı', async () => {
    const demo = await run({ SITE_ENV: 'demo', KARAY_HOSTS });
    assert.deepEqual(await run({ SITE_ENV: 'production', KARAY_HOSTS }), demo);
  });
  test('KARAY_HOSTS tanımsız (paylaşılan adres), SITE_ENV=demo: Disallow ve boş site haritası (ofis adresi sızmaz)', async () => {
    const { robots, sitemap } = await run({ SITE_ENV: 'demo', KARAY_HOSTS: undefined, VERCEL_ENV: undefined });
    assert.equal(robots, 'User-agent: *\nDisallow: /\n');
    assert.doesNotMatch(sitemap, /<loc>/);
  });
});

describe('KARAY alanında özel yüzeyler ve derleme uyarısı', () => {
  test('KARAY alanında /api, /platform, /site-onizleme, /admin, /onizleme noindex; herkese açık sayfalar açık', () => {
    for (const p of ['/api/health', '/api', '/platform', '/platform/giris', '/site-onizleme/x', '/admin', '/onizleme/a']) assert.equal(robotsTagForHost('karays.com', cfg, false, p), ROBOTS_NOINDEX, p);
    for (const p of ['/', '/robots.txt', '/sitemap.xml', '/karay', '/apix', '/platformlar']) assert.equal(robotsTagForHost('karays.com', cfg, false, p), null, p);
    assert.equal(robotsTagForHost('karays.com', cfg, true, '/api/health'), null, 'production: önceki davranış (başlık yok)');
  });
  test('derleme uyarısı: KARAY_HOSTS yok ve production değil → uyarı; tanımlı ya da production → yok', () => {
    assert.match(karayHostsBuildWarning({ SITE_ENV: 'demo' }, false), /KARAY_HOSTS derleme ortamında tanımlı değil/);
    assert.match(karayHostsBuildWarning({ KARAY_HOSTS: '  ' }, false), /UYARI/);
    assert.equal(karayHostsBuildWarning({ KARAY_HOSTS }, false), null);
    assert.equal(karayHostsBuildWarning({}, true), null);
  });
  test('next.config.ts uyarıyı yalnız derleme aşamasında yazar; proxy yolu iletir; belge derleme+çalışma zamanını söyler', () => {
    const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    assert.match(read('next.config.ts'), /NEXT_PHASE === 'phase-production-build' \|\| process\.argv\.includes\('build'\)[\s\S]{0,200}karayHostsBuildWarning\(process\.env, isIndexable\(\)\)/);
    assert.match(read('src/proxy.ts'), /robotsTagForHost\([\s\S]*?request\.nextUrl\.pathname\)/);
    assert.match(read('docs/KARAY_SITESI.md'), /hem \*\*derleme\*\* hem \*\*çalışma zamanı\*\*/);
  });
});
