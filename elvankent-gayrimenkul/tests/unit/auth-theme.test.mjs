/**
 * UI-09 giriş ekranları: ofis ailesi tokenları (buildAuthTheme/authThemeCss), ofis ekranlarında KARAYS mavisi/logosu yok,
 * gerçek metin/etiket/kimlikler korunur (görünümden bağımsız sözleşme).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { authThemeCss, buildAuthTheme } from '@/platform/branding/panel-theme';
import { contrastRatio } from '@/platform/branding/theme';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const PAIRS = [];
for (const f of ['ink', 'ink2', 'ink3', 'brandText', 'brandInk']) for (const b of ['bg', 'surf', 'bg2', 'bg3', 'brandSoft']) PAIRS.push([f, b, 4.5]);
PAIRS.push(['onBrand', 'brand', 4.5], ['onBrand', 'brandHover', 4.5], ['onMark', 'mark', 4.5], ['sideHiFg', 'sideHi', 4.5]);
for (const f of ['sideInk', 'sideInk2', 'sideInk3']) for (const b of ['sideBg', 'sideBg2']) PAIRS.push([f, b, 4.5]);
// panel çizgisi (plan çizgileri, parsel kenarı, harfler): pafta zeminlerine ≥ 3:1
PAIRS.push(['pl', 'sideBg', 3], ['pl', 'sideBg2', 3], ['draw', 'surf', 3], ['lineUi', 'surf', 3]);
for (const b of ['bg', 'surf', 'bg2']) PAIRS.push(['focus', b, 3]);

function failures(primary, accent) {
  const t = buildAuthTheme(primary, accent);
  return PAIRS.filter(([f, b, m]) => contrastRatio(t[f], t[b]) < m).map(([f, b, m]) => `${primary}/${accent} ${f}/${b} ${contrastRatio(t[f], t[b]).toFixed(2)} < ${m}`);
}

describe('buildAuthTheme: her ofis renginde AA', () => {
  test('sabit küme (zümrüt, lacivert, bordo, sarı, beyaz, siyah, gri, saf kanallar)', () => {
    const FIXED = ['#0e4d45', '#1d3a6b', '#a33523', '#f2c230', '#ffffff', '#000000', '#808080', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#f5f5f5', '#111111', '#c9a45c'];
    assert.deepEqual(FIXED.flatMap((p) => failures(p, '#b5813a')), []);
  });
  test('tohumlu rastgele 1.500 renk', () => {
    let s = 20261130;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const hex = () => `#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0')}`;
    const bad = [];
    for (let i = 0; i < 1500 && bad.length < 5; i++) bad.push(...failures(hex(), hex()));
    assert.deepEqual(bad.slice(0, 5), []);
  });
  test('geçersiz girdi varsayılana düşer; CSS yalnız doğrulanmış #rrggbb içerir', () => {
    const css = authThemeCss('red;}body{display:none', 'javascript:alert(1)', '[data-auth-surface="office"]');
    assert.ok(css.startsWith('[data-auth-surface="office"]{--pn-'));
    assert.doesNotMatch(css, /javascript|display:none|body/);
    for (const m of css.matchAll(/--pn-[a-z0-9-]+:([^;}]+)/g)) assert.match(m[1], /^#[0-9a-f]{6}$/);
    assert.ok(css.includes('--pn-pl:') && css.includes('--pn-mark:') && css.includes('--pn-on-mark:'));
  });
  test('ofis rengi baskın: parlak olmayan ofiste mark = ofis rengi tonu, KARAYS mavisi (#004cfa) üretilmez', () => {
    for (const p of ['#0e4d45', '#1d3a6b', '#a33523', '#f2c230']) {
      const css = authThemeCss(p, '#b5813a', '[data-auth-surface="office"]');
      assert.ok(!css.includes('#004cfa'), p);
    }
  });
});

describe('ofis giriş ekranları KARAYS markası taşımaz', () => {
  test('platform logosu/amblemi/maskotu içe aktarılmaz; KARAYS mavisi yazılmaz', () => {
    for (const f of ['src/components/panel/auth-card.tsx', 'src/app/admin/giris/page.tsx', 'src/app/admin/sifremi-unuttum/page.tsx', 'src/app/admin/sifre-yenile/page.tsx', 'src/app/admin/davet/page.tsx']) {
      const src = read(f);
      assert.doesNotMatch(src, /platform-wordmark|branding\/assets|karo-mascot|helper-mascot|PLATFORM_BRAND|#004cfa/i, f);
    }
  });
  test('ortak çerçeve ve stil dosyasında KARAYS logosu/amblemi yok; platform tokenları yalnız .platform sınıfında', () => {
    assert.doesNotMatch(read('src/components/panel/auth-frame.tsx'), /platform-wordmark|branding\/assets|karays-amblem/);
    const css = read('src/components/panel/auth-frame.module.css');
    const [officePart] = css.split('/* ==== PLATFORM ==== */');
    assert.doesNotMatch(officePart, /#004cfa|#0039c4|#022368|#017bfa/i);
  });
  test('ofis girişi KARAYS altyapısıyla çalışır notunu küçük metin olarak taşır; ofis adı yedeği Yönetim Paneli', async () => {
    const src = await turkceKaynak('src/components/panel/auth-card.tsx');
    assert.match(src, /KARAYS altyapısıyla çalışır/);
    assert.match(src, /'Yönetim Paneli'/);
  });
});

describe('gerçek metinler, kimlikler ve davranış korunur', () => {
  test('login-form: etiket, id, name, autocomplete, bağlantı, düğme, hata', async () => {
    const s = await turkceKaynak('src/components/panel/login-form.tsx');
    for (const t of ['label="E-posta"', 'label="Şifre"', 'id="email"', 'name="email"', 'autoComplete="username"', 'id="password"', 'name="password"', 'autoComplete="current-password"', 'minLength={6}', "'Şifreyi gizle' : 'Şifreyi göster'", 'Şifremi unuttum', 'Giriş yap', 'role="alert"', '/platform/sifremi-unuttum', '/admin/sifremi-unuttum']) assert.ok(s.includes(t), t);
    assert.doesNotMatch(s, /aria-pressed/);
    assert.match(s, /\{state\.error && \(\s*<p[^>]*role="alert"/);
  });
  test('password-form / activation-form / reset-request-form', async () => {
    const p = await turkceKaynak('src/components/panel/password-form.tsx');
    for (const t of ['Yeni şifre', 'Yeni şifre (tekrar)', 'En az 10 karakter; harf ve rakam içermeli.', 'id="confirm"', 'autoComplete="new-password"', 'minLength={10}', 'Şifreyi kaydet', 'Panele devam et', 'Zayıf', 'Orta', 'Güçlü', 'role="status"']) assert.ok(p.includes(t), t);
    const a = await turkceKaynak('src/components/panel/activation-form.tsx');
    for (const t of ['Davet kontrol ediliyor…', 'data-testid="invitation-invalid"', 'data-testid="activation-form"', 'data-testid="invitation-email"', 'Hesabımı etkinleştir', 'Giriş sayfasına git']) assert.ok(a.includes(t), t);
    const r = await turkceKaynak('src/components/panel/reset-request-form.tsx');
    for (const t of ['Bağlantı gönder', 'Giriş sayfasına dön', 'autoComplete="email"', 'role="status"']) assert.ok(r.includes(t), t);
  });
  test('sayfa başlıkları ve açıklamaları', async () => {
    const g = await turkceKaynak('src/app/admin/giris/page.tsx');
    assert.ok(g.includes('title="Yönetim paneli" description="Devam etmek için hesabınızla giriş yapın."'));
    assert.ok(g.includes('Ofis paneli ayrı bir giriş gerektirir. Ofis hesabınızla giriş yapın; açık olan diğer oturum kapanır.'));
    assert.ok((await turkceKaynak('src/app/admin/davet/page.tsx')).includes('Yönetim paneli için şifrenizi belirleyin.'));
    assert.ok((await turkceKaynak('src/app/platform/giris/page.tsx')).includes('Platform yöneticisi hesabınızla giriş yapın.'));
  });
  test('Siteye dön bağlantısı ofis çerçevesinde korunur', async () => {
    assert.match(await turkceKaynak('src/components/panel/auth-card.tsx'), /← Siteye dön/);
  });
});

describe('platform ailesi: gerçek logo, yalnız KARAYS ekibi damgası, Gün Işığı', () => {
  test('PlatformWordmark kullanılır; logo yeniden çizilmez; damga ve gerçek konsol bölümleri', () => {
    const s = read('src/components/panel/platform-auth-card.tsx');
    assert.match(s, /<PlatformWordmark/);
    assert.match(s, /Yalnız KARAYS ekibi/);
    assert.match(s, /\/organizasyonlar/);
    assert.doesNotMatch(s, /<svg[^>]*karays|animate=/i);
  });
  test('yüzey yalıtımı: giriş çerçevesi panel.css içe aktarmaz', () => {
    for (const f of ['src/components/panel/auth-frame.tsx', 'src/components/panel/platform-auth-card.tsx']) assert.doesNotMatch(read(f), /panel\.css|karay\.css/);
  });
});
