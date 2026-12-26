// Yayında olmayan ofis sitesi ("çok yakında", bakım): sayfa, eylem ve rotalar içerik göndermez. Uçtan uca karşılığı: tests/e2e/kapali-site.spec.ts
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const SITE = 'src/app/t/[tenant]/';
/** İçeriği ContentPageView / contentPageMetadata ile çizen sayfalar: kapı o bileşendedir */
const ORTAK = 'src/components/content/content-page.tsx';

describe('KPS-U kapalı site kapısı', () => {
  test('KPS-U1 her site sayfası kapıdan geçer; requireSiteTenant yalnız düzende kalır', () => {
    const sayfalar = globSync('src/app/t/**/page.tsx', { cwd: root });
    assert.ok(sayfalar.length >= 20, `sayfa bulundu: ${sayfalar.length}`);
    for (const f of [...sayfalar, ORTAK]) {
      const src = read(f);
      if (f !== ORTAK && /<ContentPageView tenantKey=/.test(src)) {
        assert.match(src, /contentPageMetadata\(/, f);
        assert.doesNotMatch(src, /queries'|getTenant/, `${f}: içeriği kendisi okumaz`);
        continue;
      }
      assert.doesNotMatch(src, /requireSiteTenant|requireTenant|getTenant\b/, f);
      // Kapı sorulduğu yerde hemen sonuçlanır: bileşen null, metadata {}
      const cagri = src.match(/openSiteTenant\(/g)?.length ?? 0;
      const kapi = src.match(/const tenant = await openSiteTenant\([^\n]+\n {2}if \(!tenant\) return (?:null|\{\});|if \(!\(await openSiteTenant\(key\)\)\) return null;/g)?.length ?? 0;
      assert.ok(cagri > 0 && kapi === cagri, `${f}: ${cagri} çağrı, ${kapi} kapı`);
      const islevler = src.match(/export (?:default )?async function (?!generateStaticParams)\w+/g) ?? [];
      assert.equal(kapi, islevler.length, `${f}: her sunucu işlevi kapıdan geçer`);
    }
    assert.match(read(`${SITE}layout.tsx`), /requireSiteTenant/);
  });

  test('KPS-U2 düzen kapalı sitede alt sayfayı ve ofis içeriğini okumadan bilgi sayfasını döner', () => {
    const src = read(`${SITE}layout.tsx`);
    const kapi = src.indexOf('if (!open)');
    assert.ok(kapi > 0);
    for (const s of ['getPublishedPosts(tenant.id', 'getRegionPages(tenant.id', '{children}']) assert.ok(src.indexOf(s) > kapi, `${s} kapıdan sonra`);
  });

  test('KPS-U3 ilan verisi dönen eylem ve rotalar site durumuna bakar', () => {
    const eylem = read('src/app/actions/public.ts');
    for (const ad of ['getPublicCards', 'getCompareDetails']) {
      const govde = eylem.slice(eylem.indexOf(`export async function ${ad}`)).split('\n}\n')[0];
      assert.match(govde, /if \(!tenant \|\| !\(await isSiteOpen\(tenant\)\)\) return \{ ok: false \};/, ad);
    }
    assert.match(read('src/app/api/sunum/route.ts'), /if \(!tenant \|\| !\(await isSiteOpen\(tenant\)\)\) return reply\(\{ status: 'not_found' \}\);/);
    assert.match(read(`${SITE}ilan/[slug]/og/route.tsx`), /tenant\.site\.status !== 'active'\) return new Response\('Not found', \{ status: 404 \}\)/);
    assert.match(read(`${SITE}og/route.tsx`), /tenant\.site\.status !== 'active' && !preview\) return new Response\('Not found', \{ status: 404 \}\)/);
  });

  test('KPS-U6 herkese açık yazma eylemleri site durumuna bakar; kapalı sitenin ayarları sunucu istemcisiyle tamamlanır', () => {
    const eylem = read('src/app/actions/public.ts');
    const kapi = /if \(tenant\.siteState !== 'open' \|\| !\(await acceptsVisitorWrites\(tenant\)\)\)/;
    const yazan = [...eylem.matchAll(/export async function (\w+)/g)].map((m) => m[1]).filter((ad) => eylem.slice(eylem.indexOf(`export async function ${ad}`)).split('\n}\n')[0].includes('.rpc('));
    assert.deepEqual(yazan, ['submitLead', 'submitSearchRequest'], 'yeni bir yazma eylemi eklenirse kapısı burada sınanır');
    for (const ad of yazan) {
      const govde = eylem.slice(eylem.indexOf(`export async function ${ad}`)).split('\n}\n')[0];
      assert.match(govde, kapi, ad);
      assert.ok(govde.search(kapi) < govde.indexOf('.rpc('), `${ad}: kapı yazmadan önce`);
      assert.match(govde, /office_rate_limited' *\) return \{ status: 'error', message: OFFICE_BUSY_MESSAGE/, ad);
    }
    const sayac = read('src/app/api/track/route.ts');
    assert.ok(sayac.indexOf('if (!(await acceptsVisitorWrites(tenant))) return noContent;') > 0 && sayac.indexOf('acceptsVisitorWrites(tenant)') < sayac.indexOf("rpc('track_event'"));
    const kiraci = read('src/platform/tenant/tenant.ts');
    assert.match(kiraci, /const full = status === 'active' \? null : await fullSettings\(org\.id\);\n {2}const settings = full \?\? settingsRes\.data \?\? defaultSettings/);
  });

  test('KPS-U7 site durumu okunamadıysa ziyaretçi kaydı yazılmaz; fonksiyonu olmayan eski şema etkilenmez', async () => {
    const { siteStatusUnread } = await import('@/platform/tenant/subscription-site-state');
    assert.equal(siteStatusUnread({ error: null }), false);
    for (const code of ['PGRST202', '42883']) assert.equal(siteStatusUnread({ error: { code } }), false, code);
    for (const error of [{ code: '57014' }, { code: '' }, {}]) assert.equal(siteStatusUnread({ error }), true);
    const yukleyici = read('src/site-config/load.ts');
    assert.match(yukleyici, /return view\.preview \|\| \(view\.status === 'active' && !tenant\.site\.statusUnread\);/);
    assert.match(read('src/platform/tenant/tenant.ts'), /statusUnread: siteStatusUnread\(siteRes\)/);
  });

  test('KPS-U5 yetkili okuma yalnız imzalı önizlemede ve panel oturumunda; sorgular süzgeçlerini kendileri yazar', () => {
    const okuyucu = read('src/site-config/site-reader.ts');
    const govde = okuyucu.slice(okuyucu.indexOf('export async function siteReader'));
    assert.match(govde, /if \(own\?\.orgId === orgId\) return \{ db: own\.db, privileged: true \};\n {2}if \(\(await previewOrgId\(\)\) === orgId\) \{/);
    assert.equal(govde.match(/createServiceClient\(/g).length, 1, 'sunucu istemcisi yalnız önizleme dalında');
    assert.match(govde, /return \{ db: createPublicClient\(tags, revalidateSeconds\), privileged: false \};\n\}\n$/);
    // Panel dalını açan tek yer yetkiyi doğrulayan tasarım önizlemesidir
    assert.deepEqual(globSync('src/**/*.{ts,tsx}', { cwd: root }).filter((f) => /withSessionReader\(/.test(read(f))), ['src/site-config/site-reader.ts', 'src/site-preview/office.ts'].filter((f) => /withSessionReader\(/.test(read(f))));
    const panel = read('src/site-preview/office.ts');
    assert.ok(panel.indexOf("requirePagePermission('settings.manage')") < panel.indexOf('withSessionReader(tenant.id, ctx.supabase'));
    for (const f of ['src/modules/properties/queries.ts', 'src/modules/content/queries.ts']) {
      const src = read(f);
      assert.doesNotMatch(src, /createPublicClient|createServiceClient/, f);
      for (const parca of src.split(/\n(?=export |async function |function )/)) {
        if (/getPropertyForPreview/.test(parca)) continue; // oturum istemcisiyle, her durumdaki ilan
        if (!/\.from\('(properties|posts|region_pages)'\)/.test(parca)) continue;
        const ad = parca.slice(0, 70);
        assert.match(parca, /\.eq\('organization_id', orgId\)/, ad);
        if (/\.from\('(properties|posts)'\)/.test(parca) && !/price_previous_currency'\)/.test(parca)) assert.match(parca, /\.is\('deleted_at', null\)/, ad);
        // Yayın durumu veritabanı kuralına bırakılmaz: sunucu istemcisi o kuralı görmez
        const durum = /\.eq\('status', 'published'\)|\.in\('status', \['published', 'sold', 'rented'\]\)/;
        if (/^function baseCardQuery/.test(parca)) {
          for (const cagri of src.match(/^.*baseCardQuery\(await .*(?:\n {4}\..*)*/gm)) assert.match(cagri, durum, cagri.trim());
        } else if (!/price_previous_currency'\)/.test(parca)) assert.match(parca, durum, ad);
        if (/(DETAIL|CARD)_SELECT\)|CARD_SELECT,/.test(parca)) assert.match(parca, /\.eq\('images\.status', 'ready'\)/, ad);
      }
    }
  });

  test('KPS-U6 kapalı sitenin boş sonucu önbellekte kalmaz: harita sorgu yapmaz, durum değişince içerik etiketleri yenilenir', () => {
    const harita = read(`${SITE}site-haritasi-xml/route.ts`);
    const get = harita.slice(harita.indexOf('export async function GET'), harita.indexOf('async function siteEntries'));
    assert.match(get, /const entries = listed \? await siteEntries\(tenant\.id, pageOn\) : \[\];/);
    assert.doesNotMatch(get, /get(SitemapProperties|InventoryCounts|RegionCounts|RegionPages|PublishedPosts)\(/);
    const yenile = read('src/site-editor/cache.ts');
    for (const etiket of ['tenants', 'org(orgId)', 'properties(orgId)', 'content(orgId)', 'redirects(orgId)']) assert.ok(yenile.includes(`updateTag(cacheTags.${etiket})`), etiket);
    // Site durumunu değiştiren her sunucu işlemi aynı yenilemeyi kullanır
    for (const f of globSync('src/app/actions/**/*.ts', { cwd: root }).filter((x) => /rpc\('site_set_status'/.test(read(x)))) assert.match(read(f), /refreshPublicSite\(orgId\)/, f);
  });

  test('KPS-U4 kapalı sitenin metadata\'sı yalnız ofis adını taşır; önizleme ve yayın aynı kalır', async () => {
    const { buildSiteMetadata } = await import('@/modules/seo/site-metadata');
    const girdi = {
      settings: { display_name: 'Örnek Ofis', description: 'gizli-tanıtım', service_area: 'gizli-bölge', favicon_url: null, og_image_url: null, google_site_verification: 'dogrulama-kodu', updated_at: '2026-01-01T00:00:00Z' },
      seo: { title: 'gizli-başlık', description: 'gizli-açıklama', robots: 'index' },
      baseUrl: 'https://ornek.example.test', indexable: true, active: true, preview: false, ownAddress: true,
    };
    const kapali = buildSiteMetadata({ ...girdi, active: false });
    assert.deepEqual(kapali.title, { default: 'Örnek Ofis', template: '%s | Örnek Ofis' });
    assert.deepEqual(kapali.robots, { index: false, follow: false });
    assert.doesNotMatch(JSON.stringify(kapali), /gizli-/);
    for (const k of ['description', 'openGraph', 'twitter', 'manifest']) assert.equal(k in kapali, false, k);
    // Kısa bakım, arama motorundaki site sahipliği doğrulamasını düşürmez
    assert.deepEqual(kapali.verification, { google: 'dogrulama-kodu' });
    for (const acik of [girdi, { ...girdi, active: false, preview: true }]) {
      const m = buildSiteMetadata(acik);
      assert.equal(m.title.default, 'gizli-başlık');
      assert.equal(m.description, 'gizli-açıklama');
      assert.equal(m.openGraph.title, 'gizli-başlık');
    }
  });
});

describe('KGO-U konsol gösterimi', () => {
  test('KGO-U1 "İlk ofis" süzülmemiş listedeki en eski kayıttır', async () => {
    const { firstCustomerId } = await import('@/modules/platform/customers');
    const liste = [{ id: 'b', created_at: '2026-02-01T00:00:00Z' }, { id: 'a', created_at: '2026-01-01T00:00:00Z' }];
    assert.equal(firstCustomerId(liste), 'a');
    assert.equal(firstCustomerId([]), undefined);
    assert.match(read('src/app/platform/(konsol)/organizasyonlar/page.tsx'), /<OrgTable orgs=\{rows\}[^\n]*firstId=\{firstCustomerId\(all\)\}/);
  });
  test('KGO-U2 konsol, abonelikleri üyelere açık tablodan okumaz', () => {
    for (const f of globSync('src/app/platform/**/*.tsx', { cwd: root })) assert.doesNotMatch(read(f), /from\('subscriptions'\)/, f);
  });
});
