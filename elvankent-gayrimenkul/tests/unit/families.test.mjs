/**
 * D7.3 — LUXURY · ARCHITECTURAL · MAP FIRST tasarım aileleri.
 *
 *  - Aile × yüzey matrisi: her ailenin her yüzey kararı kayıtlı bir desendir; derlenmiş
 *    yapılandırmadan çözümleyici aynı deseni bulur (önizleme = kiracı).
 *  - Aileler yalnızca renk değil: yapı (yüzey desenleri) birbirinden ve standarttan farklı.
 *  - Geri dönüş: aile kararı yoksa → standart; kaynağı (aile) olmayan eski site → standart.
 *  - Tema ≠ aile: tema ayrıca seçilebilir; yapı aileden, görünüm temadan.
 *  - Kiracı yalıtımı (yapılandırma düzeyi): bir kiracının derlemesi ortak katalog nesnelerini
 *    değiştirmez; iki kiracının sonucu birbirinden bağımsızdır.
 *  - Desen CSS'i ve veri ihtiyacı yalnızca seçilen desenlerde.
 *  - Sınırlar: kiracı sitesi (Site Engine) kataloğu/aileyi içe aktarmaz; sunucu desenleri
 *    istemci kodu değildir, interaktif desenler yalnızca yükleyicilerden.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATTERN_REGISTRY, findPattern } from '@/components/patterns/registry';
import { SURFACE_CONTRACTS } from '@/components/patterns/surfaces';
import { patternNeeds, resolveSurfaces } from '@/components/patterns/resolver';
import { patternCss } from '@/components/patterns/styles';
import { SURFACE_PATTERN_CSS } from '@/components/patterns/surface-css';
import { CATALOG } from '@/site-factory/catalog';
import { findDesignFamily } from '@/site-factory/families';
import { compileDesign } from '@/site-factory/compile';
import { compileManifest, manifestFromConfig, manifestSurfaces, parseManifest } from '@/site-factory/manifest';
import { parseSiteConfig } from '@/site-config/schema';
import { SITE_SURFACES } from '@/theme-engine/surfaces';
import { resolveStyle, THEMES } from '@/theme-engine/themes';
import { PALETTES } from '@/theme-engine/palettes';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const read = (rel) => readFileSync(path.join(SRC, rel), 'utf8');
function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
}

const NEW = ['luxury', 'architectural', 'map-first'];
/** Faz 1 katalog genişlemesi: 10–18. aileler (sona eklenir) */
const NEW9 = ['deniz-kiyisi', 'proje-lansman', 'plaza-ofis', 'arsa-tarla', 'kurumsal-zincir', 'butik-ofis', 'kiralik-merkezi', 'miras-konak', 'gece-premium'];
const base = () => parseSiteConfig({});
const viewOf = (design) => {
  const config = parseSiteConfig(design);
  return { config, style: resolveStyle(config) };
};
const manifest = (designFamily, variants = {}) => ({ siteType: 'real-estate-office', designFamily, variants });
const contract = Object.fromEntries(SURFACE_CONTRACTS.map((c) => [c.surface, c]));

/** Ailenin beklenen yapısı (rapordaki tasarım kararlarıyla aynı) */
const EXPECTED = {
  luxury: { navigation: 'transparent', footer: 'editorial', home: 'immersive', search: 'standard', listing: 'gallery-wide', 'property-detail': 'immersive', gallery: 'fullscreen', map: 'standard' },
  architectural: { navigation: 'structured', footer: 'structured', home: 'blueprint', search: 'standard', listing: 'ruled-index', 'property-detail': 'information-first', gallery: 'grid', map: 'standard' },
  'map-first': { navigation: 'search-bar', footer: 'discovery', home: 'map-search', search: 'map-first', listing: 'map-results', 'property-detail': 'map-first', gallery: 'carousel', map: 'map-first' },
};

describe('D7.3 aile × yüzey matrisi', () => {
  test('üç aile katalogda ve manifestte seçilebilir', () => {
    for (const id of NEW) {
      assert.ok(findDesignFamily(id), id);
      assert.doesNotThrow(() => parseManifest(manifest(id)), id);
    }
    // Aile paletleri açık şemalı (koyu palet ailenin açık zeminine karışmaz)
    for (const id of NEW) assert.equal(PALETTES.find((p) => p.id === findDesignFamily(id).palette)?.scheme, 'light', id);
    // İlk 6 aile kilitli: sıra ve kimlikler değişmedi
    assert.deepEqual(CATALOG.slice(0, 6).map((f) => f.id), ['klasik-guven', 'sinematik-vitrin', 'editoryal-luks', 'kurumsal-portfoy', 'yalin-galeri', 'dogal-yasam']);
  });

  for (const id of NEW) {
    test(`${id}: her yüzey → kayıtlı desen; manifest = çözümleyici (önizleme = kiracı)`, () => {
      const m = manifest(id);
      const surfaces = manifestSurfaces(m);
      const resolved = resolveSurfaces(viewOf(compileManifest(m, base()).design));
      for (const s of SITE_SURFACES) {
        assert.ok(findPattern(contract[s].kind, surfaces[s]), `${id}: ${s}/${surfaces[s]}`);
        assert.equal(resolved[s].id, surfaces[s], `${id}: ${s}`);
      }
      for (const [s, want] of Object.entries(EXPECTED[id])) assert.equal(resolved[s].id, want, `${id}: ${s}`);
    });
  }

  test('aileler yalnızca renk değil: yapıları birbirinden ve standarttan farklı', () => {
    const structural = ['navigation', 'footer', 'home', 'search', 'listing', 'property-detail', 'gallery', 'map'];
    const sig = Object.fromEntries(NEW.map((id) => [id, manifestSurfaces(manifest(id))]));
    for (const a of NEW) {
      const nonStandard = structural.filter((s) => !findPattern(contract[s].kind, sig[a][s]).legacy);
      assert.ok(nonStandard.length >= 6, `${a}: en az 4 yüzey D7.3 deseni olmalı (${nonStandard})`);
      for (const b of NEW.filter((x) => x !== a)) {
        const diff = structural.filter((s) => sig[a][s] !== sig[b][s]);
        assert.ok(diff.length >= 6, `${a} ↔ ${b} yalnızca ${diff.length} yüzeyde farklı`);
      }
    }
  });

  test('her D7.3 deseni en az bir ailede kullanılır (kullanılmayan kod yok) ve kendi işaretini taşır', () => {
    const used = new Set([...NEW, ...NEW9].flatMap((id) => Object.entries(manifestSurfaces(manifest(id))).map(([s, v]) => `${contract[s].kind}/${v}`)));
    for (const p of PATTERN_REGISTRY.filter((x) => !x.legacy && x.kind !== 'interaction')) {
      if (p.kind === 'gallery' && p.id === 'carousel') continue; // D7.2 deseni; Map First kullanır
      assert.ok(used.has(`${p.kind}/${p.id}`) || (p.kind === 'gallery' && p.id === 'grid'), `${p.kind}/${p.id} hiçbir ailede yok`);
      const src = read(p.source);
      assert.equal(p.marker, `karay-pattern:${p.kind}/${p.id}`);
      assert.ok(src.includes(p.marker), `${p.source} işaret yok`);
      if (!p.interactive) assert.ok(!/^'use client';/.test(src), `${p.source} sunucu deseni olmalı (istemci kodu taşımamalı)`);
    }
  });
});

describe('Geri dönüş (fallback) ve geriye dönük uyumluluk', () => {
  test('aile kararı olmayan yüzey → tema varsayılanı / standart', () => {
    const lux = manifestSurfaces(manifest('luxury'));
    assert.equal(lux.search, 'standard');
    assert.equal(lux.map, 'standard');
  });

  test('kaynağı (ailesi) olmayan eski site ve bilinmeyen aile → bütün yüzeyler standart', () => {
    for (const raw of [{}, { style: { origin: { siteType: 'real-estate-office', family: 'yok-boyle-aile' } } }]) {
      const r = resolveSurfaces(viewOf(raw));
      for (const s of ['search', 'listing', 'property-detail', 'gallery', 'map']) assert.equal(r[s].id, 'standard', s);
      assert.equal(r.home.legacy, true);
      assert.equal(manifestFromConfig(parseSiteConfig(raw)), null);
    }
  });

  test('mevcut 6 aile: yüzeyleri ve derlenmiş çıktıları D7.3 ile değişmedi (standart)', () => {
    for (const f of CATALOG.slice(0, 6)) {
      const s = manifestSurfaces(manifest(f.id));
      for (const k of ['search', 'listing', 'property-detail', 'gallery', 'map']) assert.equal(s[k], 'standard', `${f.id}/${k}`);
      assert.ok(findPattern('hero', s.home).legacy, `${f.id}: hero`);
      assert.equal(compileDesign(f, base()).style.slots, undefined, f.id);
      assert.equal(patternCss({ surfaces: [] }), '');
    }
  });
});

describe('Tema ≠ tasarım ailesi', () => {
  test('tema ayrıca seçilebilir: yapı aileden, yazı tipi/görünüm temadan; gidiş-dönüş kararlı', () => {
    const m = manifest('luxury', { theme: 'yalin' });
    const d = compileManifest(m, base()).design;
    assert.equal(d.theme, 'yalin');
    assert.equal(d.style.slots.grid, 'gallery-wide', 'yapı ailede kalır');
    assert.equal(d.style.hero, 'immersive');
    assert.equal(d.typography.heading, undefined, 'tema seçilince ailenin yazı tipi dayatılmaz');
    assert.deepEqual(manifestFromConfig(parseSiteConfig(d)).variants, { theme: 'yalin' });
    assert.equal(resolveSurfaces(viewOf(d)).listing.id, 'gallery-wide');
    // Tema seçilmezse ailenin teması ve tipografisi
    const plain = compileManifest(manifest('luxury'), base()).design;
    assert.equal(plain.theme, findDesignFamily('luxury').theme);
    assert.equal(plain.typography.heading, 'cormorant');
    assert.deepEqual(manifestFromConfig(parseSiteConfig(plain)).variants, {});
    assert.throws(() => parseManifest(manifest('luxury', { theme: 'yok' })));
    assert.ok(THEMES.yalin);
  });
});

describe('Kiracı yalıtımı (yapılandırma düzeyi)', () => {
  test('bir kiracının derlemesi ortak aile nesnelerini değiştirmez; kiracılar birbirini etkilemez', () => {
    const snapshot = JSON.stringify(CATALOG);
    const a = compileManifest(manifest('luxury', { gallery: 'carousel', theme: 'kent' }), base()).design;
    const b = compileManifest(manifest('map-first'), base()).design;
    a.style.slots.grid = 'map-results'; // A'nın yapılandırmasını sonradan bozmak
    assert.equal(JSON.stringify(CATALOG), snapshot, 'katalog değişti');
    assert.equal(b.style.slots.grid, 'map-results');
    const b2 = compileManifest(manifest('map-first'), base()).design;
    assert.deepEqual(b2, b);
    const a2 = compileManifest(manifest('luxury', { gallery: 'carousel', theme: 'kent' }), base()).design;
    assert.equal(a2.style.slots.grid, 'gallery-wide');
  });
});

describe('Desen CSS’i ve veri ihtiyacı yalnızca seçilenlerde', () => {
  const css = (id) => {
    const r = resolveSurfaces(viewOf(compileManifest(manifest(id), base()).design));
    return patternCss({ surfaces: Object.values(r).filter((p) => !p.legacy).map((p) => `${p.kind}/${p.id}`) });
  };
  test('her aile yalnızca kendi desenlerinin CSS’ini taşır', () => {
    for (const a of NEW) {
      const mine = css(a);
      const own = new Set(Object.values(resolveSurfaces(viewOf(compileManifest(manifest(a), base()).design))).map((p) => `${p.kind}/${p.id}`));
      for (const [key, rule] of Object.entries(SURFACE_PATTERN_CSS)) {
        if (!rule) continue;
        assert.equal(mine.includes(rule), own.has(key), `${a}: ${key}`);
      }
    }
  });
  test('harita konumu yalnızca Map First listesinde istenir', () => {
    for (const id of [...CATALOG.map((f) => f.id)]) {
      const v = viewOf(compileManifest(manifest(id), base()).design);
      assert.equal(patternNeeds(v, 'map-points'), id === 'map-first', id);
    }
    assert.equal(patternNeeds(null, 'map-points'), false);
  });
});

describe('Sınırlar', () => {
  test('kiracı sitesi (Site Engine) kataloğu/aileyi içe aktarmaz (yanlış aile importu)', () => {
    const files = [...walk(path.join(SRC, 'components/patterns')), ...walk(path.join(SRC, 'components/site')), ...walk(path.join(SRC, 'app/t'))];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      assert.ok(!/from '@\/site-factory/.test(src), `${path.relative(SRC, f)} Site Factory'yi içe aktarıyor`);
    }
  });
  test('desenler aile adıyla dallanmaz (aile adı/kimliği desen kodunda yok)', () => {
    for (const f of walk(path.join(SRC, 'components/patterns'))) {
      if (f.endsWith('README.md')) continue;
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
      for (const fam of ["'luxury'", "'architectural'", 'origin.family', 'designFamily']) assert.ok(!code.includes(fam), `${path.relative(SRC, f)}: ${fam}`);
    }
  });
});

describe('D7.4 Header ve Footer yüzeyleri', () => {
  const pick = (id, variants = {}) => resolveSurfaces(viewOf(compileManifest(manifest(id, variants), base()).design));
  const LEGACY_HEADER = ['classic', 'centered', 'floating'];
  const LEGACY_FOOTER = ['classic', 'contact', 'minimal'];

  test('aile varsayılanı: standart / Luxury / Architectural / Map First', () => {
    for (const f of CATALOG.slice(0, 6)) {
      const r = pick(f.id);
      assert.ok(LEGACY_HEADER.includes(r.navigation.id) && r.navigation.legacy, `${f.id} header`);
      assert.ok(LEGACY_FOOTER.includes(r.footer.id) && r.footer.legacy, `${f.id} footer`);
    }
    for (const [id, h, f] of [['luxury', 'transparent', 'editorial'], ['architectural', 'structured', 'structured'], ['map-first', 'search-bar', 'discovery']]) {
      const r = pick(id);
      assert.equal(r.navigation.id, h, id);
      assert.equal(r.footer.id, f, id);
      assert.equal(r.navigation.legacy, undefined);
    }
  });

  test('manifest varyantı ailenin header/footer kararını ezer; gidiş-dönüş kararlı', () => {
    const r = pick('luxury', { header: 'structured', footer: 'discovery' });
    assert.equal(r.navigation.id, 'structured');
    assert.equal(r.footer.id, 'discovery');
    const back = manifestFromConfig(parseSiteConfig(compileManifest(manifest('luxury', { header: 'classic' }), base()).design));
    assert.deepEqual(back.variants, { header: 'classic' });
    // Eski aile + yeni header: yapılar bağımsız seçilebilir
    assert.equal(pick('klasik-guven', { header: 'search-bar' }).navigation.id, 'search-bar');
  });

  test('bilinmeyen / null / ailesiz → mevcut standart header ve footer', () => {
    for (const v of [null, undefined]) {
      assert.ok(resolveSurfaces(v).navigation.legacy);
      assert.ok(resolveSurfaces(v).footer.legacy);
    }
    const tampered = viewOf({ style: { headerLayout: 'yok', footerLayout: '<script>' } });
    assert.ok(LEGACY_HEADER.includes(resolveSurfaces(tampered).navigation.id));
    assert.ok(LEGACY_FOOTER.includes(resolveSurfaces(tampered).footer.id));
    assert.throws(() => parseManifest(manifest('luxury', { header: 'yok' })));
    // Görünüm elle bozulmuşsa (şemayı atlayan): yine kayıtlı bir standart desen
    const raw = { config: parseSiteConfig({}), style: { ...resolveStyle(parseSiteConfig({})), headerLayout: 'yok', footerLayout: 'yok' } };
    assert.ok(resolveSurfaces(raw).navigation.legacy);
    assert.ok(resolveSurfaces(raw).footer.legacy);
  });

  test('önizleme = yayın: aynı manifestten header/footer aynı desen', () => {
    for (const id of CATALOG.map((f) => f.id)) {
      const s = manifestSurfaces(manifest(id));
      const r = pick(id);
      assert.equal(r.navigation.id, s.navigation, id);
      assert.equal(r.footer.id, s.footer, id);
    }
  });

  test('SiteFrame header/footer’ı YALNIZCA yüzey çizicilerinden çizer (paralel yol yok)', () => {
    const frame = read('components/site/site-frame.tsx');
    assert.match(frame, /<HeaderSurface /);
    assert.match(frame, /<FooterSurface /);
    assert.ok(!/<SiteHeader |<SiteFooter /.test(frame), 'SiteFrame eski bileşeni doğrudan çiziyor');
    for (const f of ['components/patterns/header/surface.tsx', 'components/patterns/footer/surface.tsx']) {
      const src = read(f);
      assert.match(src, /resolvePattern\(props\.view, '(navigation|footer)'\)/, f);
    }
  });

  test('katalog donmuş: aile nesneleri değiştirilemez (mutasyon koruması)', () => {
    const lux = findDesignFamily('luxury');
    assert.ok(Object.isFrozen(CATALOG) && Object.isFrozen(lux) && Object.isFrozen(lux.style) && Object.isFrozen(lux.style.slots));
    assert.throws(() => {
      lux.style.headerLayout = 'classic';
    });
    assert.throws(() => {
      CATALOG[0].style = {};
    });
    assert.equal(findDesignFamily('luxury').style.headerLayout, 'transparent');
  });

  test('desen kodunda kiracı adı / slug / sabit kiracı dalı yok', () => {
    for (const f of walk(path.join(SRC, 'components/patterns'))) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
      assert.ok(!/elvankent/i.test(code), `${path.relative(SRC, f)}: kiracı adı`);
      assert.ok(!/tenant\.(slug|key|id)\s*===|settings\.display_name\s*===|organizationId\s*===/.test(code), `${path.relative(SRC, f)}: kiracıya özel dal`);
    }
  });
});

// ------------------------------------------------------------------------------------------------
// FAZ 1 · KATALOG GENİŞLEMESİ: 10–18. aileler (9 yeni aile, 5 yeni tema, 6 yeni desen)
// ------------------------------------------------------------------------------------------------
const EXPECTED9 = {
  'deniz-kiyisi': { navigation: 'floating', footer: 'discovery', home: 'mosaic', search: 'standard', listing: 'standard', 'property-detail': 'standard', gallery: 'carousel', map: 'standard' },
  'proje-lansman': { navigation: 'transparent', footer: 'editorial', home: 'poster', search: 'standard', listing: 'gallery-wide', 'property-detail': 'immersive', gallery: 'fullscreen', map: 'standard' },
  'plaza-ofis': { navigation: 'structured', footer: 'structured', home: 'tabbed', search: 'standard', listing: 'standard', 'property-detail': 'information-first', gallery: 'grid', map: 'standard' },
  'arsa-tarla': { navigation: 'classic', footer: 'structured', home: 'map-search', search: 'map-first', listing: 'ruled-index', 'property-detail': 'map-first', gallery: 'grid', map: 'standard' },
  'kurumsal-zincir': { navigation: 'utility', footer: 'band', home: 'split', search: 'standard', listing: 'standard', 'property-detail': 'standard', gallery: 'grid', map: 'standard' },
  'butik-ofis': { navigation: 'centered', footer: 'minimal', home: 'centered', search: 'standard', listing: 'feature-first', 'property-detail': 'standard', gallery: 'grid', map: 'standard' },
  'kiralik-merkezi': { navigation: 'utility', footer: 'classic', home: 'tabbed', search: 'map-first', listing: 'standard', 'property-detail': 'information-first', gallery: 'standard', map: 'standard' },
  'miras-konak': { navigation: 'classic', footer: 'editorial', home: 'editorial', search: 'standard', listing: 'feature-first', 'property-detail': 'immersive', gallery: 'grid', map: 'standard' },
  'gece-premium': { navigation: 'transparent', footer: 'editorial', home: 'immersive', search: 'standard', listing: 'gallery-wide', 'property-detail': 'immersive', gallery: 'fullscreen', map: 'standard' },
};
const NEW_PATTERNS = ['hero/tabbed', 'hero/mosaic', 'hero/poster', 'header/utility', 'footer/band', 'listing/feature-first'];
const NEW_THEMES = ['deniz', 'plaza', 'tarla', 'miras', 'gece'];

describe('Faz 1: 9 yeni aile (10–18)', () => {
  test('katalog sırası: ilk 9 aile değişmedi, 9 yeni aile sonuna eklendi', () => {
    assert.deepEqual(CATALOG.slice(0, 9).map((f) => f.id), ['klasik-guven', 'sinematik-vitrin', 'editoryal-luks', 'kurumsal-portfoy', 'yalin-galeri', 'dogal-yasam', ...NEW]);
    assert.deepEqual(CATALOG.slice(9, 18).map((f) => f.id), NEW9);
    // APEX + SIGNATURE (17.12.2026): üç aile yine SONA eklendi
    assert.deepEqual(CATALOG.slice(18).map((f) => f.id), ['apex-kurumsal', 'apex-seckin', 'apex-cagdas']);
    assert.equal(CATALOG.length, 21);
  });

  for (const id of NEW9) {
    test(`${id}: her yüzey → kayıtlı desen; manifest = çözümleyici; beklenen yapı`, () => {
      const m = manifest(id);
      const surfaces = manifestSurfaces(m);
      const resolved = resolveSurfaces(viewOf(compileManifest(m, base()).design));
      for (const s of SITE_SURFACES) {
        assert.ok(findPattern(contract[s].kind, surfaces[s]), `${id}: ${s}/${surfaces[s]}`);
        assert.equal(resolved[s].id, surfaces[s], `${id}: ${s} önizleme ≠ kiracı`);
      }
      for (const [s, want] of Object.entries(EXPECTED9[id])) assert.equal(resolved[s].id, want, `${id}: ${s}`);
    });
  }

  test('yeni 6 desenin her biri en az bir yeni ailede kullanılır, işaretini taşır ve sunucu bileşenidir', () => {
    const used = new Set(NEW9.flatMap((id) => Object.entries(manifestSurfaces(manifest(id))).map(([s, v]) => `${contract[s].kind}/${v}`)));
    for (const key of NEW_PATTERNS) {
      assert.ok(used.has(key), `${key} hiçbir yeni ailede yok`);
      const [kind, pid] = key.split('/');
      const p = findPattern(kind, pid);
      assert.ok(p && !p.legacy && !p.interactive, key);
      assert.equal(p.marker, `karay-pattern:${kind}/${pid}`);
      const src = read(p.source);
      assert.ok(src.includes(p.marker), `${p.source}: işaret yok`);
      assert.ok(!/^'use client';/.test(src), `${p.source}: sunucu deseni olmalı`);
    }
  });

  test('ayrışma: (tema, palet) benzersiz; (hero, header, kart düzeni, footer) benzersiz; aynı temada başlık yazı tipi + ana renk farklı', () => {
    const resolved = CATALOG.map((f) => {
      const d = compileDesign(f, base());
      const s = resolveStyle(parseSiteConfig(d));
      const palette = PALETTES.find((p) => p.id === d.colors.preset);
      return { id: f.id, theme: d.theme, palette: d.colors.preset, tuple: [s.hero, s.headerLayout, s.cardLayout, s.footerLayout].join('/'), heading: d.typography.heading ?? THEMES[d.theme].fonts.heading, primary: palette.tokens.primary };
    });
    assert.equal(new Set(resolved.map((r) => `${r.theme}/${r.palette}`)).size, resolved.length, 'tema + palet çifti yinelendi');
    assert.equal(new Set(resolved.map((r) => r.tuple)).size, resolved.length, 'hero/header/kart/footer dörtlüsü yinelendi');
    for (const a of resolved)
      for (const b of resolved.filter((x) => x.id > a.id && x.theme === a.theme)) assert.ok(a.heading !== b.heading || a.primary !== b.primary, `${a.id} ↔ ${b.id}: aynı temada aynı yazı tipi ve ana renk`);
  });

  test('bilerek paylaşılan hero (arsa-tarla ↔ map-first: map-search): en az 5/8 yüzey farklı; tema, palet ve tipografi farklı', () => {
    const sig = (id) => manifestSurfaces(manifest(id));
    const a = sig('arsa-tarla');
    const b = sig('map-first');
    assert.equal(a.home, b.home);
    const diff = Object.keys(a).filter((s) => a[s] !== b[s]);
    assert.ok(diff.length >= 5, `yalnızca ${diff.length} yüzey farklı (${diff})`);
    const fa = findDesignFamily('arsa-tarla');
    const fb = findDesignFamily('map-first');
    assert.notEqual(fa.theme, fb.theme);
    assert.notEqual(fa.palette, fb.palette);
    assert.notDeepEqual(compileDesign(fa, base()).typography.heading ?? THEMES[fa.theme].fonts.heading, fb.typography.heading);
  });

  test('yeni temalar yalnızca harf; yeni ailelerin teması/paleti/fontu kayıtlı; ilk 9 aile yeni desen/tema seçmez', () => {
    for (const t of NEW_THEMES) assert.match(t, /^[a-z]+$/);
    for (const id of NEW9) assert.ok(NEW_THEMES.includes(findDesignFamily(id).theme) || THEMES[findDesignFamily(id).theme], id);
    const newTheme = new Set(NEW9.filter((id) => NEW_THEMES.includes(findDesignFamily(id).theme)));
    assert.equal(newTheme.size, 5 + 0, 'beş yeni temanın her biri bir yeni ailede kullanılmalı');
    for (const f of CATALOG.slice(0, 9)) {
      assert.ok(!NEW_THEMES.includes(f.theme), f.id);
      const used = Object.entries(manifestSurfaces(manifest(f.id))).map(([s, v]) => `${contract[s].kind}/${v}`);
      for (const key of NEW_PATTERNS) assert.ok(!used.includes(key), `${f.id} yeni deseni seçiyor: ${key}`);
    }
  });

  test('her yeni ailenin CSS’i yalnızca kendi yeni desenlerini taşır; ilk 9 ailenin sayfasına yeni desen CSS’i girmez', () => {
    const css = (id) => {
      const r = resolveSurfaces(viewOf(compileManifest(manifest(id), base()).design));
      return patternCss({ surfaces: Object.values(r).filter((p) => !p.legacy).map((p) => `${p.kind}/${p.id}`) });
    };
    for (const id of [...NEW, ...CATALOG.slice(0, 6).map((f) => f.id), ...NEW9]) {
      const mine = css(id);
      const own = new Set(Object.values(resolveSurfaces(viewOf(compileManifest(manifest(id), base()).design))).map((p) => `${p.kind}/${p.id}`));
      for (const key of NEW_PATTERNS) assert.equal(mine.includes(SURFACE_PATTERN_CSS[key]), own.has(key), `${id}: ${key}`);
    }
  });

  test('mozaik hero yalnızca gerçek kapaklardan beslenir: sözleşmede mosaic alanı var, kiracı verisi dışında kaynak yok', () => {
    const contracts = read('components/patterns/contracts.ts');
    assert.match(contracts, /mosaic\?: PropertyCard\[\]/);
    const src = read('components/patterns/hero/mosaic.tsx');
    assert.ok(!/unsplash|placeholder|picsum/i.test(src));
  });
});
