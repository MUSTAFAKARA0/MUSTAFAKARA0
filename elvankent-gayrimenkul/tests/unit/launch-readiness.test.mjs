/**
 * FAZ 0 — Ticari yayına hazırlık (launch readiness) birim testleri.
 *
 *  LR-01  Canlı geçiş belgesi depodaki TÜM migration'ları listeler (yeni migration unutulamaz)
 *  LR-02  Son kontrol betiği her KARAY migration'ını ayrı satırla denetler; şema sürümü son dosyayla aynı
 *  LR-03  Yedek iş akışı yetkileri korur (--no-privileges yok) ve kritik veri parmak izini yazar
 *  LR-04  Panel bağlantısı (davet): kendi adresi olmayan ofis BAŞKA müşterinin alan adına düşmez
 *  LR-05  E-posta: geçici hatada sınırlı yeniden deneme, kalıcı hatada deneme yok, aynı anahtar
 *  LR-06  Şifre sıfırlama: KARAY e-posta sağlayıcısı, güvenilir kök adres, hız sınırı, after()
 *  LR-07  Anında yayına çıkan düzenleyiciler bunu açıkça söyler (taslak sanılmaz)
 *  LR-08  CI'nin veritabanı işi E2E ön koşullarını sağlar: demo ortamı, ofis sahibi + süper admin yönetici;
 *         CI'da RLS ve E2E testleri yalnızca geçici yerel Supabase'e bağlanır (production'a yönelirse durur);
 *         CI'nin yazdığı .env.local bash ve Node tarafından aynı değerlerle okunur (K-11)
 *  LR-09  CI ve yedek iş akışlarındaki her iş sabit çalıştırıcı imajında (ubuntu-24.04) çalışır; imaj
 *         ubuntu-latest etiketiyle kendiliğinden değişmez (K-16)
 *  LR-10  KARAYS migration runbook'u (supabase/ops/karays_brand/): uygulama betiğindeki gövde migration
 *         dosyasıyla birebir aynı; okuyan betikler tek SELECT; yazan betikler tek işlem; 03 yalnızca önceki
 *         ya da kendi şema sürümünde uygular; 02'nin ürettiği yorumlar tek satırdır (K-17)
 *  LR-11  CI tedarik zinciri: her action tam commit SHA'sıyla sabit; Supabase CLI sürümü sabit; gitleaks
 *         arşivi SHA-256 ile doğrulanır; çalışma anında npx ile paket indirilmez (K-18)
 *  LR-12  Yalnız güvenlik yaması adayı: patch özeti kayıtlı; iş akışı, README ve patch aynı tabanı ve ağacı
 *         söyler; aday iş akışı yalnızca doğrulama dalında çalışır, gizli değer kullanmaz (K-19)
 *  LR-13  Bekleyen migration'lar (supabase/pending): son migration'dan sonra sıralanır, şema sürümünü
 *         değiştirmez; CI demo verisinden sonra uygular; OPS-02 bayrağı varsayılan kapalı (K-19)
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { tenantBaseUrls } from '../../src/platform/tenant/host.ts';
import { isIndexable, showsDemoNotice } from '../../src/lib/site-env.ts';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const migrations = readdirSync(new URL('supabase/migrations/', root)).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();

describe('LR-01 canlı geçiş belgesi', () => {
  test('V1 sonrası her migration dosyası belgede ve doğru sırada', () => {
    const doc = read('docs/PRODUCTION_MIGRATION.md');
    const block = doc.slice(doc.indexOf('```', doc.indexOf('## Uygulanacak dosyalar')) + 3);
    const listed = block.slice(0, block.indexOf('```')).split('\n').map((l) => l.trim()).filter(Boolean);
    const expected = migrations.filter((f) => !f.startsWith('20260922'));
    assert.deepEqual(listed, expected, 'docs/PRODUCTION_MIGRATION.md listesi migration klasörüyle aynı olmalı');
    assert.match(doc, new RegExp(`Toplam \\*\\*${expected.length} dosya\\*\\*`));
  });
  test('runbook dosya sayısı güncel (klasörden hesaplanır)', () => {
    const v1 = migrations.filter((f) => f.startsWith('20260922')).length;
    const runbook = read('docs/DEPLOYMENT_RUNBOOK.md');
    const m = runbook.match(/klasörde (\d+) dosya; V1'de (\d+)'ü uygulanmış, geri kalan (\d+) dosya sırayla uygulanır/);
    assert.ok(m, 'runbook adım 3: "klasörde N dosya; V1\'de K\'ü uygulanmış, geri kalan M dosya sırayla uygulanır" biçimi yok');
    assert.equal(Number(m[1]), migrations.length, 'runbook: klasördeki toplam migration sayısı yanlış');
    assert.equal(Number(m[2]), v1, 'runbook: V1 dosya sayısı yanlış');
    assert.equal(Number(m[3]), migrations.length - v1, 'runbook: uygulanacak dosya sayısı yanlış');
  });
});

describe('LR-02 son kontrol ve şema sürümü', () => {
  const postflight = read('supabase/ops/postflight_v2.sql');
  test('2026-10-04 ve sonrası her migration son kontrolde adıyla geçer', () => {
    for (const f of migrations.filter((m) => m >= '20261004')) assert.ok(postflight.includes(f), `${f} son kontrolde yok`);
  });
  test('karay_schema_version son migration dosyasının kimliğini döndürür', () => {
    const latest = migrations.at(-1);
    const sql = read(`supabase/migrations/${latest}`);
    assert.match(sql, /function public\.karay_schema_version\(\)/, 'son migration karay_schema_version tanımlamalı');
    assert.ok(sql.includes(`'${latest.slice(0, 14)}'::text`), 'sürüm dosya kimliğiyle aynı olmalı');
  });
  test('ön kontrol (prelaunch) şema sürümünü migration klasöründen okur', () => {
    const pre = read('scripts/prelaunch-check.mjs');
    assert.match(pre, /karay_schema_version/);
    assert.match(pre, /readdirSync\(migrationsDir\)/);
  });
  test('şifre sıfırlama sınırı yalnızca sunucu anahtarıyla', () => {
    const sql = read('supabase/migrations/20261010000001_password_reset_requests.sql');
    assert.match(sql, /revoke all on function public\.auth_password_reset_allowed\(text, text\) from public, anon, authenticated/);
    assert.match(sql, /grant execute on function public\.auth_password_reset_allowed\(text, text\) to service_role/);
    assert.match(sql, /security definer\s+set search_path = ''/);
  });
});

describe('LR-03 yedek', () => {
  const wf = read('../.github/workflows/elvankent-backup.yml');
  // Faz 3: pg_dump iş akışından scripts/backup-db.sh betiğine taşındı (iş akışı betiği çalıştırır)
  const script = read('scripts/backup-db.sh');
  test('pg_dump yetkileri korur', () => {
    const dump = script.split('\n').find((l) => /^\s*pg_dump "\$SUPABASE_DB_URL"/.test(l));
    assert.ok(dump, 'pg_dump satırı var');
    assert.doesNotMatch(dump, /--no-privileges/);
    assert.match(dump, /--format=custom/);
    assert.match(wf, /bash elvankent-gayrimenkul\/scripts\/backup-db\.sh/, 'iş akışı yedek betiğini çalıştırır');
    for (const l of wf.split('\n').filter((x) => /\bpg_dump\b/.test(x) && !/^\s*#/.test(x))) assert.doesNotMatch(l, /--no-privileges/);
  });
  test('parmak izi üretilir ve yedekle birlikte saklanır', () => {
    assert.match(script, /backup_fingerprint\.sql/);
    assert.match(wf, /fingerprint\.txt" "dest:\$BUCKET\/db\//);
  });
  test('parmak izi betiği kritik tabloları kapsar ve kişisel veri yazmaz', () => {
    const fp = read('supabase/ops/backup_fingerprint.sql');
    for (const t of ['organizations', 'organization_members', 'organization_domains', 'site_configs', 'site_config_revisions', 'properties', 'media_assets', 'leads', 'organization_invitations', 'auth.users', 'storage.objects']) {
      assert.ok(fp.includes(`'${t}'`), `${t} kapsanmalı`);
    }
    assert.doesNotMatch(fp, /\bemail\b|full_name|phone/, 'kişisel alan okunmaz');
  });
  test('belge sağlayıcı yedeğini KARAY yedeğinden ayırır ve --no-privileges kullanmaz', () => {
    const doc = read('docs/BACKUP_RESTORE.md');
    assert.match(doc, /Sağlayıcı yedeği \(Supabase\)/);
    assert.match(doc, /KARAY'ın kontrol ettiği yedek/);
    assert.match(doc, /`--no-privileges` KULLANMAYIN/);
  });
});

describe('LR-04 panel bağlantısı kökü', () => {
  const base = { slug: 'yeni-ofis', isDefault: false, siteUrl: 'https://ilk-musteri.com/', karayHosts: [] };
  test('aktif birincil alan adı varsa site ve panel o adreste', () => {
    assert.deepEqual(tenantBaseUrls({ ...base, primaryDomain: 'yeniofis.com', karayHosts: ['karay.com.tr'] }), { siteBaseUrl: 'https://yeniofis.com', panelBaseUrl: 'https://yeniofis.com', ownAddress: true });
  });
  test('alan adı yoksa ve KARAY alan adı tanımlıysa panel KARAY adresinde; başka müşterinin alan adında DEĞİL', () => {
    const r = tenantBaseUrls({ ...base, karayHosts: ['karay.com.tr', 'www.karay.com.tr'] });
    assert.equal(r.panelBaseUrl, 'https://karay.com.tr');
    assert.notEqual(new URL(r.panelBaseUrl).host, 'ilk-musteri.com');
  });
  test('platform kök alan adı varsa alt alan adı', () => {
    assert.deepEqual(tenantBaseUrls({ ...base, platformRootDomain: 'KARAY.app', karayHosts: ['karay.com.tr'] }), { siteBaseUrl: 'https://yeni-ofis.karay.app', panelBaseUrl: 'https://yeni-ofis.karay.app', ownAddress: true });
  });
  test('varsayılan kiracı kendi adresini kullanır', () => {
    assert.deepEqual(tenantBaseUrls({ ...base, isDefault: true, karayHosts: ['karay.com.tr'] }), { siteBaseUrl: 'https://ilk-musteri.com', panelBaseUrl: 'https://ilk-musteri.com', ownAddress: true });
  });
  test('yerel geliştirme: localhost KARAY adresi panel kökü olmaz (port kaybolur)', () => {
    assert.equal(tenantBaseUrls({ ...base, siteUrl: 'http://localhost:3000', karayHosts: ['localhost'] }).panelBaseUrl, 'http://localhost:3000');
  });
  test('davet bağlantısı panel kökünü kullanır', () => {
    assert.match(read('src/modules/platform/invitations/service.ts'), /invitationLink\(tenant\.panelBaseUrl, token\)/);
  });
});

describe('LR-05 e-posta sağlayıcısı', async () => {
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.RESEND_API_KEY = 'unit-test-key';
  process.env.RESEND_API_BASE = 'http://email.invalid';
  process.env.EMAIL_FROM = 'KARAY Test <test@example.test>';
  const email = await import('@/modules/notifications/email');
  const realFetch = globalThis.fetch;
  /** Sırayla verilen yanıtlar: sayı → HTTP durumu, 'timeout' / 'network' → istisna */
  function script(steps) {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, key: init.headers['Idempotency-Key'] ?? null, body: JSON.parse(init.body) });
      const step = steps[Math.min(calls.length - 1, steps.length - 1)];
      if (step === 'timeout') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      if (step === 'network') throw new TypeError('fetch failed');
      return new Response(JSON.stringify(step === 200 ? { id: `m-${calls.length}` } : { name: 'error' }), { status: step });
    };
    return calls;
  }
  const msg = { to: ['a@example.test'], subject: 'Konu', text: 't', html: '<p>t</p>' };
  const restore = () => (globalThis.fetch = realFetch);

  test('başarı: tek deneme, kimlik döner', async () => {
    const calls = script([200]);
    const r = await email.sendEmail(msg, { idempotencyKey: 'k1' });
    restore();
    assert.equal(r.ok, true);
    assert.equal(r.attempts, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].key, 'k1');
  });
  test('5xx ve zaman aşımı: yeniden denenir, AYNI anahtarla (çift e-posta yok)', async () => {
    const calls = script([503, 'timeout', 200]);
    const r = await email.sendEmail(msg, { idempotencyKey: 'davet/1' });
    restore();
    assert.equal(r.ok, true);
    assert.equal(r.attempts, 3);
    assert.deepEqual(calls.map((c) => c.key), ['davet/1', 'davet/1', 'davet/1']);
  });
  test('429 (sağlayıcı hız sınırı) yeniden denenir; deneme sayısı sınırlı', async () => {
    const calls = script([429]);
    const r = await email.sendEmail(msg, { retries: 2 });
    restore();
    assert.equal(r.ok, false);
    assert.equal(calls.length, 3);
    assert.match(r.error, /HTTP 429/);
  });
  test('kalıcı hata (4xx: anahtar/gönderici/alıcı) yeniden denenmez', async () => {
    const calls = script([422]);
    const r = await email.sendEmail(msg);
    restore();
    assert.equal(r.ok, false);
    assert.equal(calls.length, 1);
  });
  test('ağ hatası: istisna fırlatmaz, sonuç döner; içerik loglanmaz', async () => {
    script(['network']);
    const r = await email.sendEmail(msg, { retries: 1 });
    restore();
    assert.equal(r.ok, false);
    assert.equal(r.attempts, 2);
    assert.equal(r.error, 'TypeError');
  });
  test('alıcı yoksa gönderilmez', async () => {
    const calls = script([200]);
    const r = await email.sendEmail({ ...msg, to: [] });
    restore();
    assert.equal(r.skipped, true);
    assert.equal(calls.length, 0);
  });
  test('sağlayıcıya bağımlılık tek dosyada: başka hiçbir yerde Resend API çağrısı yok', () => {
    const offenders = [];
    const walk = (dir) => {
      for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
        const p = `${dir}${e.name}`;
        if (e.isDirectory()) walk(`${p}/`);
        else if (/\.(ts|tsx)$/.test(e.name) && p !== 'src/modules/notifications/email.ts' && /api\.resend\.com|resendApiBase|serverEnv\.email\.resendApiKey/.test(read(p))) offenders.push(p);
      }
    };
    walk('src/');
    assert.deepEqual(offenders.filter((p) => p !== 'src/lib/server-env.ts'), []);
  });
});

describe('LR-06 şifre sıfırlama', async () => {
  const auth = read('src/app/actions/auth.ts');
  const fn = auth.slice(auth.indexOf('export async function requestPasswordReset'), auth.indexOf('export async function updatePassword'));
  test('bağlantı güvenilir kök adresle üretilir; X-Forwarded-Host kullanılmaz', () => {
    assert.match(fn, /trustedRequestOrigin\(\)/);
    assert.doesNotMatch(auth, /x-forwarded-host/i);
  });
  test('üretim yolu: hız sınırı → after() içinde generateLink → KARAY e-posta sağlayıcısı', () => {
    const rate = fn.indexOf("rpc('auth_password_reset_allowed'");
    const later = fn.indexOf('after(');
    assert.ok(rate > 0 && later > rate, 'önce hız sınırı, sonra after()');
    // Sınır aşıldıysa bağlantı üretilmeden döner (after() kurulmaz)
    assert.match(fn.slice(rate, later), /if \(!allowed\) return \{ error: 'Çok fazla istek gönderildi/);
    const inAfter = fn.slice(later);
    assert.match(inAfter, /generateLink\(\{ type: 'recovery'/);
    assert.match(inAfter, /sendPasswordResetEmail\(/);
    assert.match(inAfter, /token_hash=\$\{encodeURIComponent\(tokenHash\)\}&type=recovery/);
  });
  test('hesap yoksa da aynı yanıt (kullanıcı listesi tahmin edilemez)', () => {
    assert.match(fn, /if \(linkError \|\| !tokenHash\) return;/);
    assert.ok((fn.match(/return \{ message: RESET_SENT_MESSAGE \}/g) ?? []).length >= 2);
  });
  test('e-posta veritabanına düz yazılmaz (tuzlu özet)', () => {
    assert.match(auth, /createHmac\('sha256', key\)\.update\(`eg-password-reset\|\$\{email\}`\)/);
  });
  test('e-posta konusu bağlantı içermez', async () => {
    const { buildPasswordResetEmail } = await import('@/modules/notifications/auth-emails');
    const link = 'https://ofis.example/admin/auth/callback?token_hash=abcdef0123456789&type=recovery&next=%2Fadmin%2Fsifre-yenile';
    const m = buildPasswordResetEmail({ link, platform: false });
    assert.doesNotMatch(m.subject, /token|http/i);
    assert.ok(m.text.includes(link));
    assert.ok(m.html.includes(link.replace(/&/g, '&amp;')));
  });
  test('güvenilir kök: yalnızca ortam adresleri, geliştirme adresleri veya çözülen kiracı', () => {
    const t = read('src/platform/tenant/tenant.ts');
    const body = t.slice(t.indexOf('export async function trustedRequestOrigin'));
    assert.match(body, /get\('host'\)/);
    assert.doesNotMatch(body.slice(0, body.indexOf('\n}\n')), /x-forwarded/i);
    assert.match(body, /return tenant \? `https:\/\/\$\{host\}` : fallback;/);
  });
});

describe('LR-07 anında yayına çıkan düzenleyiciler', () => {
  test('sayfa metni düzenleyicisi "Kaydet ve yayınla" der ve uyarı gösterir', () => {
    const s = read('src/components/admin/content/page-editor.tsx');
    assert.match(s, /<Save \/>\} Kaydet ve yayınla\s*<\/Button>/, 'düğme etiketi');
    assert.match(s, /text-\[15\.5px\] font-bold">Kaydet ve yayınla</, 'bölüm başlığı');
    assert.match(s, /taslak akışında değildir/);
    assert.match(s, /Sayfa kaydedildi ve sitede yayına alındı\./);
  });
  test('yönlendirme penceresi taslak olmadığını söyler', () => {
    assert.match(read('src/components/admin/seo/redirect-dialog.tsx'), /Taslak yoktur: kaydedildiği anda sitede etkin olur/);
  });
  test('site yönetimi › sayfalar kapsamı ayırır', () => {
    assert.match(read('src/components/site-editor/structure-forms.tsx'), /data-testid="pages-draft-scope"/);
  });
});

describe('LR-08 CI E2E ortamı', () => {
  // E2E ön koşulları (tests/e2e/acceptance.spec.ts): demo ortamı (DEMO ORTAMI şeridi, noindex) ve hem ofis
  // sahibi hem KARAY süper admini olan bir yönetici. CI bunları sağlamazsa testler yerelde geçip CI'da düşer.
  const wf = read('../.github/workflows/elvankent-ci.yml');
  const database = wf.split(/\n {2}database:\n/)[1]?.split(/\n {2}[a-z][\w-]*:\n/)[0] ?? '';
  const tmp = (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'karay-ci-env-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
  };
  const checkEnv = (file) =>
    spawnSync(process.execPath, ['scripts/check-env-file.mjs', file], { cwd: fileURLToPath(root), encoding: 'utf8', timeout: 30_000 });
  // CI'nin .env.local'ı yazan bloğu (env_line … } > .env.local) örnek yerel Supabase değerleriyle geçici klasörde
  // çalıştırılır: testler YAML metnine değil, CI'nin gerçekten yazacağı dosyaya bakar
  const writeCiEnv = (dir) => {
    const block = database.match(/^( *)env_line\(\) \{\n[\s\S]*?^\1\} > \.env\.local$/m);
    assert.ok(block, ".env.local'ı yazan blok bulundu");
    const script = block[0].split('\n').map((l) => l.slice(block[1].length)).join('\n');
    const env = { PATH: process.env.PATH, API_URL: 'http://127.0.0.1:54321', ANON_KEY: 'anon.ornek.imza', SERVICE_ROLE_KEY: 'servis.ornek.imza', PUBLISHABLE_KEY: 'sb_publishable_ornek', SECRET_KEY: 'sb_secret_ornek' };
    const r = spawnSync('bash', ['--noprofile', '--norc', '-c', `set -euo pipefail\n${script}`], { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return path.join(dir, '.env.local');
  };
  test('veritabanı işi uygulamayı ve testleri demo ortamında çalıştırır', (t) => {
    assert.ok(database, 'database işi bulundu');
    const text = readFileSync(writeCiEnv(tmp(t)), 'utf8');
    assert.equal(text.match(/^SITE_ENV=/gm)?.length, 1, 'SITE_ENV bir kez yazılır');
    const env = parseEnv(text).SITE_ENV;
    assert.equal(env, 'demo');
    // Ana test işi yeni tür Supabase anahtarlarıyla koşar (eski tür database-legacy-schema işinde sınanır)
    assert.equal(parseEnv(text).NEXT_PUBLIC_SUPABASE_ANON_KEY, 'sb_publishable_ornek');
    assert.equal(parseEnv(text).SUPABASE_SERVICE_ROLE_KEY, 'sb_secret_ornek');
    const prev = process.env.SITE_ENV;
    process.env.SITE_ENV = env;
    try {
      assert.equal(showsDemoNotice(), true, 'DEMO ORTAMI şeridi görünür');
      assert.equal(isIndexable(), false, 'noindex');
    } finally {
      if (prev === undefined) delete process.env.SITE_ENV;
      else process.env.SITE_ENV = prev;
    }
  });
  test('E2E yöneticisi ofis sahibi ve süper admin olarak oluşturulur', () => {
    const line = database.split('\n').find((l) => /npm run create-admin -- /.test(l) && !/^\s*#/.test(l));
    assert.ok(line, 'create-admin satırı var');
    assert.match(line, /--role=owner\b/);
    assert.match(line, /--super-admin\b/);
    assert.match(line, /e2e-admin@example\.test/);
    assert.match(database, /E2E_ADMIN_EMAIL: e2e-admin@example\.test/);
  });
  test("CI'da RLS ve E2E testleri yerel olmayan bir Supabase'e bağlanmadan durur", () => {
    const run = (args, env) => spawnSync(process.execPath, args, { cwd: fileURLToPath(root), env: { ...process.env, CI: 'true', ...env }, encoding: 'utf8', timeout: 60_000 });
    const remote = { NEXT_PUBLIC_SUPABASE_URL: 'https://ornek-proje.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x', SUPABASE_SERVICE_ROLE_KEY: 'x' };
    const config = ['--input-type=module', '-e', "await import('./playwright.config.ts')"];
    for (const args of [['tests/security/rls.test.mjs'], ['tests/security/subscription-limits.test.mjs'], ['tests/security/membership-changes.test.mjs'], config]) {
      const r = run(args, remote);
      assert.notEqual(r.status, 0, args.join(' '));
      assert.match(r.stderr, /CI: NEXT_PUBLIC_SUPABASE_URL yerel değil/, args.join(' '));
    }
    // Yerel adreste koruma devreye girmez (yalnızca yapılandırma yüklenir; ağ isteği yapılmaz)
    assert.equal(run(config, { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' }).status, 0);
  });
  test('.env.local bash ve Node tarafından aynı değerlerle okunur (K-11)', (t) => {
    const file = writeCiEnv(tmp(t));
    const r = checkEnv(file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\d+ değişken bash ve Node tarafından aynı değerlerle okunuyor/);
    // K-11'e yol açan değer iki tarafta da aynı metin olarak okunur ("E2E hazırlık" adımı dosyayı bash ile yükler)
    const sender = 'KARAY CI <davet@example.test>';
    const sh = spawnSync('bash', ['--noprofile', '--norc', '-c', 'set -euo pipefail; set -a; . "$1"; set +a; printf %s "$EMAIL_FROM"', 'bash', file], {
      env: { PATH: process.env.PATH },
      encoding: 'utf8',
    });
    assert.equal(sh.status, 0, sh.stderr);
    assert.equal(sh.stdout, sender);
    assert.equal(parseEnv(readFileSync(file, 'utf8')).EMAIL_FROM, sender);
    // CI dosyayı yazar yazmaz, testlerden ve "E2E hazırlık" adımından önce denetler
    assert.match(database, /\} > \.env\.local\n +node scripts\/check-env-file\.mjs \.env\.local\n/);
  });
  test('denetleyici bash ile Node farklı okuduğunda durur ve değer yazdırmaz', (t) => {
    const dir = tmp(t);
    const cases = [
      // K-11'in kendisi (eski CI satırı): bash için yönlendirme ve sözdizimi hatası, Node için metin
      ['EMAIL_FROM=KARAY CI <davet@example.test>', /bash dosyayı okuyamadı \(çıkış \d+\); satır 2: EMAIL_FROM$/m],
      // iki taraf da okur ama farklı değerle: Node çift tırnak içinde \n'i satır sonuna çevirir, bash çevirmez
      ['SATIR="birinci\\nikinci-5b2e"', /^ {2}- SATIR: bash ve Node farklı değer okuyor$/m],
      // bash "true" komutunu çalıştırır ve değişkeni tanımlamaz; Node değeri "komut-degeri-3f9a true" okur
      ['KOMUT=komut-degeri-3f9a true', /^ {2}- KOMUT: bash tanımlamıyor$/m],
      // yalnızca bash'in tanımladığı değişken (Node satırı başka bir ad olarak okur)
      ['declare ICINDE=bash-degeri-9d1f', /^ {2}- ICINDE: yalnızca bash tanımlıyor$/m],
    ];
    cases.forEach(([line, expected], i) => {
      const file = path.join(dir, `durum-${i}.env`);
      writeFileSync(file, `GIZLI_ORNEK='gizli-ornek-7c1d'\n${line}\n`);
      const r = checkEnv(file);
      assert.equal(r.status, 1, `${line}: ${r.stdout}`);
      assert.match(r.stderr, expected, line);
      assert.doesNotMatch(r.stdout + r.stderr, /gizli-ornek-7c1d|davet@example|ikinci-5b2e|komut-degeri-3f9a|bash-degeri-9d1f/, `${line}: değer yazdırılmaz`);
    });
    const quoted = path.join(dir, 'tirnakli.env');
    writeFileSync(quoted, "EMAIL_FROM='KARAY CI <davet@example.test>'\n");
    assert.equal(checkEnv(quoted).status, 0, 'aynı değer tek tırnakla iki tarafta da aynı okunur');
  });
});

describe('LR-09 sabit çalıştırıcı imajı (K-16)', () => {
  // ubuntu-latest 19.10.2026'dan itibaren Ubuntu 26'ya taşınıyor. CI'nin doğruladığı ortam ubuntu-24.04'tür;
  // yeni imaj, CI'da doğrulanıp ayrı bir commit'le seçilir (etiket kendiliğinden kaymaz).
  const LR09 = [['elvankent-ci.yml', 2], ['elvankent-backup.yml', 2], ['elvankent-r2-diagnose.yml', 1], ['elvankent-restore-drill.yml', 1], ['elvankent-ki23-canli-denetim.yml', 1], ['elvankent-yedek-izleme.yml', 1], ['elvankent-kesinti-izleme.yml', 1]];
  const LR09_FILES = LR09.map(([f]) => f);
  test('depodaki her iş akışı LR-09 listesinde', () => {
    const all = readdirSync(new URL('../.github/workflows/', root)).sort();
    assert.deepEqual(all, [...LR09_FILES].sort(), 'klasörde listede olmayan ya da listede olup klasörde olmayan dosya yok');
  });
  for (const [file, minJobs] of LR09) {
    test(`${file}: her iş ubuntu-24.04 üzerinde çalışır`, () => {
      const jobs = read(`../.github/workflows/${file}`).split(/\njobs:\n/)[1] ?? '';
      const names = [...jobs.matchAll(/^ {2}([a-z][\w-]*):$/gm)].map((m) => m[1]);
      const runners = [...jobs.matchAll(/^ {4}runs-on:(.*)$/gm)].map((m) => m[1].trim());
      // Aynı depodaki yeniden kullanılabilir iş akışını çağıran iş runs-on taşımaz; çağrılan dosya bu listede denetlenir
      const calls = [...jobs.matchAll(/^ {4}uses: \.\/\.github\/workflows\/(elvankent-[\w-]+\.yml)$/gm)].map((m) => m[1]);
      for (const called of calls) assert.ok(LR09_FILES.includes(called), `${file}: çağrılan ${called} LR-09 listesinde`);
      assert.ok(names.length >= minJobs, `${file}: işler bulundu`);
      assert.equal(runners.length + calls.length, names.length, `${file}: her işte runs-on var (${names.join(', ')})`);
      assert.deepEqual([...new Set(runners)], ['ubuntu-24.04']);
    });
  }
});

describe('LR-10 KARAYS migration runbook (K-17)', () => {
  // supabase/ops/karays_brand/: 20261018000001'i canlıda tek başına uygulayan betikler. Migration dosyası
  // değişip 03 değişmezse canlıya provası yapılmamış bir gövde gider; okuyan betikler canlıya yazamaz.
  const dir = 'supabase/ops/karays_brand/';
  const file = '20261018000001_karays_brand.sql';
  const prev = migrations[migrations.indexOf(file) - 1];
  // Tırnak içindeki metin (ör. üretilen 'begin;' satırları) ifade sayılmaz
  const statements = (sql) =>
    sql
      .split('\n')
      .filter((l) => !/^\s*--/.test(l))
      .join('\n')
      .replace(/'(?:[^']|'')*'/g, "''")
      .trim();
  test('03 uygulama betiğindeki migration gövdesi dosyayla birebir aynı', () => {
    const apply = read(`${dir}03_apply.sql`);
    const start = apply.indexOf(`-- ---- ${file}`);
    const end = apply.indexOf('-- ---- gövde sonu');
    assert.ok(start > 0 && end > start, 'gövde işaretleri var');
    const migration = read(`supabase/migrations/${file}`);
    // Gövde ilk ifadeyle başlar (başlıktaki yorumlu geri dönüş satırları gövde değildir)
    const bodyStart = migration.search(/^alter table /m);
    assert.ok(bodyStart > 0, 'migration gövdesi bulundu');
    assert.equal(apply.slice(apply.indexOf('\n', start) + 1, end).trim(), migration.slice(bodyStart).trim());
  });
  test('okuyan betikler (01, 02, 04) tek bir SELECT', () => {
    for (const f of ['01_preflight.sql', '02_rollback_script.sql', '04_postflight.sql']) {
      const code = statements(read(dir + f));
      assert.match(code, /^with\n/, `${f}: with … select`);
      assert.equal(code.match(/;/g)?.length, 1, `${f}: tek ifade`);
      assert.ok(code.endsWith(';'), `${f}: ifade sonda biter`);
      assert.doesNotMatch(code, /^\s*(begin|commit|insert|update|delete|alter|create|drop|grant|revoke|do)\b/im, `${f}: yazma ifadesi yok`);
      // xpath(query_to_xml(…, tableforest)) boş sonuçta hata verir ve değeri XML kaçışlı (&amp;) döndürür
      assert.doesNotMatch(code, /\bxpath\(/, `${f}: değerler xmltable ile okunur`);
      // '…'::regprocedure sorgu derlenirken çözülür: nesne yoksa CASE koruması işe yaramaz (to_regprocedure kullanılır)
      assert.doesNotMatch(code, /''::reg(procedure|class)\b/, `${f}: nesne adı sabit dönüşümle çözülmez`);
    }
  });
  test('yazan betikler (03, 05) tek işlem ve kilit zaman aşımıyla', () => {
    for (const f of ['03_apply.sql', '05_rollback.sql']) {
      const sql = read(dir + f);
      assert.match(sql, /^begin;\nset local lock_timeout = '5s';\nset local statement_timeout = '60s';$/m, f);
      assert.equal(sql.match(/^begin;$/gm)?.length, 1, `${f}: tek begin`);
      assert.equal(sql.match(/^commit;$/gm)?.length, 1, `${f}: tek commit`);
    }
  });
  test('02 ürettiği yorum satırlarını tek satıra indirir (veritabanı metni komuta dönüşmez)', () => {
    // company_name gibi elle girilen bir değer satır sonu içerirse "--" yorumu orada biter ve kalan
    // metin, geri dönüş betiğinde veritabanı sahibi yetkisiyle çalışan bir komut olur
    assert.match(
      read(`${dir}02_rollback_script.sql`),
      /^select case when betik like '--%' then regexp_replace\(betik, '\[\\r\\n\]\+', ' ', 'g'\) else betik end as betik from \($/m,
    );
  });
  test('03 yalnızca önceki ya da kendi şema sürümünde uygular (daha yenisinde sürüm geriye gitmez)', () => {
    assert.ok(prev, 'önceki migration bulundu');
    assert.match(
      read(`${dir}03_apply.sql`),
      new RegExp(`if surum is null or surum not in \\('${prev.slice(0, 14)}', '${file.slice(0, 14)}'\\) then\n\\s+raise exception 'DUR:`),
    );
  });
  test('05 genel geri dönüş bir önceki migration dosyasının şema sürümüne döner', () => {
    assert.ok(prev, 'önceki migration bulundu');
    assert.match(read(`${dir}05_rollback.sql`), new RegExp(`eski_surum +constant text := '${prev.slice(0, 14)}'`));
  });
});

describe('LR-11 CI tedarik zinciri (K-18)', () => {
  // Etiket (@v4) ve dal (@v1) taşınabilir: ele geçirilen bir etiket depodaki her iş akışında kod çalıştırır.
  // Tam commit SHA'sı çalışan kodu sabitler; yorumdaki sürüm güncelleme için okunur.
  const workflows = ['elvankent-ci.yml', 'elvankent-backup.yml', 'elvankent-r2-diagnose.yml', 'elvankent-restore-drill.yml', 'elvankent-ki23-canli-denetim.yml'].map((f) => [f, read(`../.github/workflows/${f}`)]);
  test('her action tam commit SHA ile sabit ve sürüm yorumu taşır', () => {
    for (const [f, wf] of workflows) {
      const uses = [...wf.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)].map((m) => [m[1], m[2].trim()]);
      assert.ok(uses.length > 0, `${f}: action bulundu`);
      for (const [ref, comment] of uses) {
        // Aynı depodaki yeniden kullanılabilir iş akışı: çağıranla AYNI commit'ten okunur (sabitlenecek dış kod yok).
        // Yalnız bu biçim muaf; başka depodan iş akışı çağrısı (owner/repo/.github/workflows/x.yml@ref) yine SHA ister.
        if (/^\.\/\.github\/workflows\/elvankent-[\w-]+\.yml$/.test(ref)) { assert.equal(comment, '', `${f}: ${ref}`); continue; }
        assert.match(ref, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, `${f}: ${ref} SHA ile sabit değil`);
        assert.match(comment, /^# v\d+\.\d+\.\d+$/, `${f}: ${ref} sürüm yorumu yok`);
      }
    }
  });
  test('Supabase CLI sürümü sabit (latest/beta değil)', () => {
    for (const [f, wf] of workflows.filter(([, wf]) => wf.includes('supabase/setup-cli@'))) {
      // Adım, bir sonraki "- " ile başlayan (girintili) adımda biter; sonraki adımların version: alanı sayılmaz
      const step = wf.slice(wf.indexOf('supabase/setup-cli@')).split(/\n\s*- /)[0];
      assert.match(step, /^\s+version: \d+\.\d+\.\d+$/m, f);
    }
  });
  test('gitleaks arşivi SHA-256 ile doğrulanıp öyle açılır', () => {
    const ci = workflows[0][1];
    const archive = ci.match(/gitleaks_(\d+\.\d+\.\d+)_linux_x64\.tar\.gz/)?.[0];
    assert.ok(archive, 'gitleaks arşivi bulundu');
    const check = ci.indexOf(`  ${archive}' | sha256sum -c -`);
    assert.ok(check > 0, 'arşiv özeti denetleniyor');
    assert.match(ci.slice(check - 80, check), /'[0-9a-f]{64}$/, 'özet 64 haneli SHA-256');
    assert.ok(ci.indexOf(`tar -xzf ${archive}`) > check, 'arşiv özet denetiminden sonra açılır');
    assert.doesNotMatch(ci, /curl[^\n]*\|\s*tar/, 'indirilen arşiv denetlenmeden açılmaz');
  });
  test('çalışma anında npx ile paket indirilmez', () => {
    for (const [f, wf] of workflows) assert.doesNotMatch(wf, /npx\s+(--yes|-y)\b/, f);
  });
});

describe('LR-12 yalnız güvenlik yaması adayı (K-19)', () => {
  // Aday ayrı dal olarak itilmez (Preview açardı); patch bu klasörde saklanır; sınama iş akışı işi bitince kaldırıldı.
  const dir = 'release/security-only/';
  test('patch özeti kayıtlı SHA-256 ile aynı', () => {
    const [hash, name] = read(`${dir}security-only-ff2f7da.patch.sha256`).trim().split(/\s+/);
    assert.equal(name, 'security-only-ff2f7da.patch');
    assert.equal(createHash('sha256').update(readFileSync(new URL(`../../${dir}${name}`, import.meta.url))).digest('hex'), hash);
  });
  test('README ve patch aynı taban ve ağacı söyler', () => {
    const base = 'ff2f7da5444b39b837cf36af7d04526ba44e92e7';
    const tree = '29f81af937b1f211c04b1d25db6e396c8b59a146';
    const readme = read(`${dir}README.md`);
    assert.ok(readme.includes(base) && readme.includes(tree));
    assert.match(read(`${dir}security-only-ff2f7da.patch`), /^From 57fdbb7/);
  });
  test('hiçbir iş akışı aday klasörünü okumaz ya da değişince çalışmaz; dağıtım komutu yok', () => {
    const dosyalar = readdirSync(new URL('../.github/workflows/', root));
    assert.ok(dosyalar.length > 0);
    for (const f of dosyalar) {
      assert.doesNotMatch(read(`../.github/workflows/${f}`), /release\/security-only|claude\/karay-ci-dogrulama|git push|vercel (deploy|--prod)|npx vercel/i, f);
    }
  });
});

describe('LR-13 bekleyen migration\'lar (K-19)', () => {
  // supabase/pending/: canlıya uygulanmayan, karar ya da onay bekleyen migration'lar. CI hepsini uygular;
  // şema sürümü ve yayın runbook'u (migrations/) değişmez.
  const pending = readdirSync(new URL('supabase/pending/', root)).filter((f) => f.endsWith('.sql')).sort();
  const latestMigration = migrations.at(-1).slice(0, 14);
  test('bekleyen dosyalar son migration\'dan sonra sıralanır ve şema sürümünü değiştirmez', () => {
    assert.ok(pending.length > 0);
    for (const f of pending) {
      assert.match(f, /^\d{14}_[a-z0-9_]+\.sql$/);
      assert.ok(f.slice(0, 14) > latestMigration, `${f} son migration'dan önce`);
      assert.doesNotMatch(read(`supabase/pending/${f}`), /function public\.karay_schema_version\(\)/, f);
      assert.ok(!migrations.includes(f), `${f} hem pending hem migrations'da`);
    }
  });
  test('CI database işi demo verisinden sonra bekleyen migration\'ları uygular', () => {
    const ci = read('../.github/workflows/elvankent-ci.yml');
    const seed = ci.indexOf('-f /tmp/seed.sql');
    const apply = ci.indexOf('for f in supabase/pending/*.sql; do psql "$DB_URL" -X -v ON_ERROR_STOP=1');
    assert.ok(seed > 0 && apply > seed);
    assert.ok(apply < ci.indexOf('- name: Birim + güvenlik testleri'));
  });
  test('KI-37 PENDING=none ayağı: bekleyen dosya uygulamaz, bunu denetler ve medya E2E\'sini koşar', () => {
    const ci = read('../.github/workflows/elvankent-ci.yml');
    const legacy = ci.split(/\n {2}database-legacy-schema:\n/)[1]?.split(/\n {2}[a-z][\w-]*:\n/)[0] ?? '';
    assert.ok(legacy, 'database-legacy-schema işi var');
    assert.match(legacy, /needs: \[changes, quality\]/);
    assert.doesNotMatch(legacy, /supabase\/pending\/\*\.sql|rehearse-runbooks/, 'bekleyen dosya uygulanmaz');
    assert.match(legacy, /to_regprocedure\('public\.media_finalize\([^)]*\)'\) is null/, 'şemanın bekleyen dosyasız olduğu denetlenir');
    assert.match(legacy, /npx playwright test tests\/e2e\/admin\.spec\.ts tests\/e2e\/acceptance\.spec\.ts/);
  });
  test('OPS-02 bayrağı varsayılan kapalı; güvenlik testleri sırayla çalışır', () => {
    const flag = read('supabase/pending/20261025000002_ops02_subscription_limits.sql');
    assert.match(flag, /add column if not exists enforce_subscription_limits boolean not null default false/);
    assert.match(JSON.parse(read('package.json')).scripts['test:rls'], /--test-concurrency=1 tests\/security\/\*\.test\.mjs/);
  });
});

describe('LR-14 O-5 runbook\'ları: quota_lock, OPS-02, media_quota_lock, company_name, media_finalize_rpc, media_privileges, media_storage_slots, media_stray_sweep, media_size_guard, tenant_member_guard, license_no, pilot_trial_end, org_setup, tenant_hardening, platform_admin_mfa, subscription_entitlements, feature_matrix, customer_management, sales_pipeline, search_criteria, tasks_today, calendar_digest, activity_integrity, crm_analytics, customer_assign, match_core, assignment_scope, match_events ve presentations (supabase/ops)', () => {
  // Bekleyen migration'ları canlıda tek başına uygulayan betikler (karays_brand ile aynı düzen, LR-10).
  // Pending dosya değişip 03/04/05 değişmezse canlıya provası yapılmamış bir gövde gider.
  const runbooks = [
    { dir: 'supabase/ops/quota_lock/', pending: '20261025000001_quota_lock.sql', first: 'create or replace function public.quota_lock', fn: 'public.quota_lock', hashFrom: 'create or replace function public.quota_lock' },
    { dir: 'supabase/ops/ops02_limits/', pending: '20261025000002_ops02_subscription_limits.sql', first: 'alter table public.platform_settings', fn: 'public.org_plan', hashFrom: 'create or replace function public.org_plan' },
    { dir: 'supabase/ops/media_quota_lock/', pending: '20261026000001_media_quota_lock.sql', first: 'create or replace function public.media_quota_check', fn: 'public.media_quota_check', hashFrom: 'create or replace function public.media_quota_check' },
    // WP-A2: A (RPC + kuyruk) ve B (sütun yetkileri). B'nin gövdesi 'do $guard$' ile başlar ('apply A first'); A, B'den önce sıralanır
    { dir: 'supabase/ops/media_finalize_rpc/', pending: '20261027000001_media_finalize_rpc.sql', first: 'create or replace function public.media_finalize', fn: 'public.media_finalize', hashFrom: 'create or replace function public.media_finalize' },
    { dir: 'supabase/ops/media_privileges/', pending: '20261027000002_media_column_privileges.sql', first: 'do $guard$', fn: 'public.media_assets_pending_shape', hashFrom: 'create or replace function public.media_assets_pending_shape' },
    // KI-37: C (depolama yuvaları) 'apply B first' ile başlar; B'den sonra sıralanır, B'den önce geri alınır
    { dir: 'supabase/ops/media_storage_slots/', pending: '20261027000003_media_storage_slots.sql', first: 'do $guard$', fn: 'public.media_storage_slot_guard', hashFrom: 'create or replace function public.media_storage_slot_guard' },
    // KI-38: D (başıboş dosya listesi) yalnız A'ya dayanır
    { dir: 'supabase/ops/media_stray_sweep/', pending: '20261031000001_media_stray_sweep.sql', first: 'do $guard$', fn: 'public.media_stray_objects', hashFrom: 'create or replace function public.media_stray_objects' },
    // KI-42: E (orijinal boyut koruması) 'apply C first' ile başlar; C'den sonra sıralanır, C'den önce geri alınır
    { dir: 'supabase/ops/media_size_guard/', pending: '20261108000001_media_size_guard.sql', first: 'do $guard$', fn: 'public.media_storage_size_guard', hashFrom: 'create or replace function public.media_storage_size_guard' },
    // P0-3: F (izinsiz üyelik, yabancı og_media_id) bağımsız
    // P0-8: G (yetki belgesi numarası sütunu) bağımsız; fonksiyon gövdesi yok
    // PILOT: H (deneme bitişi) bağımsız
    { dir: 'supabase/ops/pilot_trial_end/', pending: '20261108000004_pilot_trial_end.sql', first: 'create or replace function public.platform_set_trial_end', fn: 'public.platform_set_trial_end', hashFrom: 'create or replace function public.platform_set_trial_end' },
    // PILOT: I (ilk kurulum + tasarım kilidi) bağımsız
    { dir: 'supabase/ops/org_setup/', pending: '20261108000005_org_setup.sql', first: 'create table if not exists public.organization_setup (', fn: 'public.org_setup_complete', hashFrom: 'create or replace function public.org_setup_complete' },
    { dir: 'supabase/ops/license_no/', pending: '20261108000003_license_no.sql', first: 'alter table public.organization_settings', fn: null, hashFrom: null },
    // KI-46: J (kiracı izolasyonu kalanları) bağımsız
    { dir: 'supabase/ops/tenant_hardening/', pending: '20261124000001_tenant_hardening.sql', first: 'create or replace function public.get_public_collection(p_token text)', fn: 'public.crm_assignee_guard', hashFrom: 'create or replace function public.crm_assignee_guard' },
    // P1-A: K (platform yöneticisi MFA zorunluluğu) bağımsız
    { dir: 'supabase/ops/platform_admin_mfa/', pending: '20261206000001_platform_admin_mfa.sql', first: 'alter table public.platform_settings', fn: 'public.is_super_admin', hashFrom: 'create or replace function public.is_super_admin' },
    // P1-C: L (abonelik ve paket hakları) bağımsız; 06 aşama raporu isteğe bağlı (salt okunur, ayrıca denetlenir)
    { dir: 'supabase/ops/subscription_entitlements/', pending: '20261207000001_subscription_entitlements.sql', first: 'alter table public.platform_settings', fn: 'public.org_entitlement_core', hashFrom: 'create or replace function public.org_entitlement_core', optional: ['06_asama_raporu.sql'] },
    // P2-0: FM (merkezi özellik matrisi) L ve quota_lock'a dayanır; 06 açma / 07 kapama isteğe bağlı (sahip onayıyla)
    { dir: 'supabase/ops/feature_matrix/', pending: '20261208000001_feature_matrix.sql', first: 'alter table public.platform_settings', fn: 'public.org_feature_set_core', hashFrom: 'create or replace function public.org_feature_set_core', optional: ['06_activate.sql', '07_deactivate.sql'] },
    { dir: 'supabase/ops/customer_management/', pending: '20261209000001_customer_management.sql', first: 'create table if not exists public.crm_settings', fn: 'public.crm_customer_visible', hashFrom: 'create or replace function public.crm_customer_visible' },
    // P2-B: SP (satış aşamaları) P2-A ve P2-0'a dayanır
    { dir: 'supabase/ops/sales_pipeline/', pending: '20261215000001_sales_pipeline.sql', first: 'create table if not exists public.pipeline_stages', fn: 'public.leads_stage_guard', hashFrom: 'create or replace function public.leads_stage_guard' },
    // P2-D: SC (arama kriterleri) P2-B, P2-A ve P2-0'a dayanır
    { dir: 'supabase/ops/search_criteria/', pending: '20261222000001_search_criteria.sql', first: 'create table if not exists public.search_criteria (', fn: 'public._crm_criteria_write', hashFrom: 'create or replace function public._crm_criteria_write' },
    { dir: 'supabase/ops/tasks_today/', pending: '20261229000001_tasks_today.sql', first: 'create or replace function public.crm_local_date', fn: 'public.crm_save_task', hashFrom: 'create or replace function public.crm_save_task', optional: ['03_parca_1.sql', '03_parca_2.sql', '03_parca_3.sql', '03_parca_4.sql', '03_parca_5.sql'] },
    { dir: 'supabase/ops/calendar_digest/', pending: '20270105000001_calendar_digest.sql', first: 'insert into public.feature_catalog (key, label, kind) values', fn: 'public.digest_claim', hashFrom: 'create or replace function public.digest_claim', optional: ['03_parca_1.sql', '03_parca_2.sql'] },
    // P2-E: AI (etkinlik bütünlüğü + devir kaydı) P2-C2'ye; AN (analitik, yalnız okuma fonksiyonları) AI'ya dayanır
    { dir: 'supabase/ops/activity_integrity/', pending: '20270115000001_activity_integrity.sql', first: 'alter table public.platform_settings add column if not exists activity_integrity_since', fn: 'public.crm_activity_integrity', hashFrom: 'create or replace function public.crm_activity_integrity' },
    { dir: 'supabase/ops/crm_analytics/', pending: '20270115000002_crm_analytics.sql', first: 'create or replace function public._crm_an_ratio', fn: 'public.crm_analytics', hashFrom: 'create or replace function public.crm_analytics(', optional: ['03_parca_1.sql', '03_parca_2.sql', '03_parca_3.sql'] },
    // P2-F: CA (müşteri devri tek işlemde, tek fonksiyon) P2-A ve P2-E'ye (AI) dayanır
    { dir: 'supabase/ops/customer_assign/', pending: '20270201000001_customer_assign.sql', first: 'create or replace function public.crm_assign_customer', fn: 'public.crm_assign_customer', hashFrom: 'create or replace function public.crm_assign_customer' },
    // P3-1: MC (KARAYS Match çekirdeği, yalnız okuma fonksiyonları) P2-D, P2-C1, abonelik ve paket matrisine dayanır
    { dir: 'supabase/ops/match_core/', pending: '20270208000001_match_core.sql', first: 'create or replace function public._crm_match_gate', fn: 'public._crm_match_pairs', hashFrom: 'create or replace function public._crm_match_pairs' },
    // AS (görme ≠ devretme): crm_scope_guard (P2-A) yeni tanım; 05 P2-A gövdesine birebir döner
    { dir: 'supabase/ops/assignment_scope/', pending: '20270215000001_assignment_scope.sql', first: 'create or replace function public.crm_manager_org_ids', fn: 'public.crm_scope_guard', hashFrom: 'create or replace function public.crm_scope_guard' },
    // P3-2: ME (eşleşme olayları, bildirim, işaret) P3-1 ve P2-C1 bildirimlerine dayanır; tablolar boş başlar
    { dir: 'supabase/ops/match_events/', pending: '20270222000001_match_events.sql', first: 'create table if not exists public.match_events', fn: 'public._match_refresh', hashFrom: 'create or replace function public._match_refresh(p_org', optional: ['03_parca_1.sql', '03_parca_2.sql', '03_parca_3.sql', '03_parca_4.sql', '03_parca_5.sql', '03_parca_6.sql'] },
    // P4-1: PS (Akıllı Sunum: anahtar özeti, ziyaretçi uçları, olaylar) P3-2 ve P2-C1 bildirimlerine dayanır; anahtar geçişi tek yönlüdür
    { dir: 'supabase/ops/presentations/', pending: '20270301000001_presentations.sql', first: 'alter table public.collections\n  add column if not exists token_hash', fn: 'public._present_resolve', hashFrom: 'create or replace function public._present_resolve', optional: ['03_parca_1.sql', '03_parca_2.sql', '03_parca_3.sql', '03_parca_4.sql', '03_parca_5.sql'] },
    { dir: 'supabase/ops/tenant_member_guard/', pending: '20261108000002_tenant_member_guard.sql', first: 'create or replace function public.organization_members_target_guard', fn: 'public.organization_members_target_guard', hashFrom: 'create or replace function public.organization_members_target_guard' },
    // G-1 / G-2: görev okuma = yazma (ortak yardımcı), görme ≠ devretme; G-3: yönetici başka yöneticiyi yönetemez
    { dir: 'supabase/ops/task_scope/', pending: '20270308000001_task_scope.sql', first: 'create or replace function public.crm_task_visible_for', fn: 'public.crm_save_task', hashFrom: 'create or replace function public.crm_save_task' },
    { dir: 'supabase/ops/member_admin_guard/', pending: '20270315000001_member_admin_guard.sql', first: 'create or replace function public.organization_members_admin_guard', fn: 'public.organization_members_admin_guard', hashFrom: 'create or replace function public.organization_members_admin_guard' },
    // G-6: görev bildirimi ve sabah özeti görev görünürlüğüyle aynı kural
    { dir: 'supabase/ops/task_notify_scope/', pending: '20270322000001_task_notify_scope.sql', first: '-- Sabah özeti için görev görünürlüğü: alıcı açık parametre', fn: 'public.crm_sync_my_notifications', hashFrom: 'create or replace function public.crm_sync_my_notifications' },
    // G-5: istemci rollerinde gereksiz tablo ve sıra yetkileri
    { dir: 'supabase/ops/privilege_cleanup/', pending: '20270329000001_privilege_cleanup.sql', first: 'revoke truncate, references, trigger on all tables in schema public', fn: 'public.privilege_audit', hashFrom: 'create or replace function public.privilege_audit' },
    // G-4: ekip daveti — üyelik yalnız davetlinin kabulüyle oluşur; üye ekleme yanıtı hesabın varlığını açığa çıkarmaz
    { dir: 'supabase/ops/member_invites/', pending: '20270405000001_member_invites.sql', first: 'create table if not exists public.organization_member_invites (', fn: 'public.member_invite_accept', hashFrom: 'create or replace function public.member_invite_accept' },
    // P5-1: Talep Radar (yalnız okuma fonksiyonları + analytics.demand paket satırları)
    { dir: 'supabase/ops/demand_radar/', pending: '20270510000001_demand_radar.sql', first: 'insert into public.feature_catalog (key, label, kind) values', fn: 'public.crm_radar', hashFrom: 'create or replace function public.crm_radar(', optional: ['03_parca_1.sql', '03_parca_2.sql', '03_parca_3.sql', '03_parca_4.sql'] },
    // P5-3: Talep Radar boşluk (tek okuma fonksiyonu; DR ve KARAYS Match'e dayanır)
    { dir: 'supabase/ops/demand_radar_gap/', pending: '20270517000001_demand_radar_gap.sql', first: 'create or replace function public.crm_radar_gap(p_org uuid', fn: 'public.crm_radar_gap', hashFrom: 'create or replace function public.crm_radar_gap(', optional: ['03_parca_1.sql', '03_parca_2.sql'] },
    // ST: elle plan atamada süresiz tam hak yok (dönem sonu yazılır); ödeme olayları yalnız billing.manage + süper yönetici
    { dir: 'supabase/ops/subscription_term/', pending: '20270524000001_subscription_term.sql', first: 'drop function if exists public.platform_set_org_plan(uuid, text, public.subscription_status);', fn: 'public.platform_set_org_plan', hashFrom: 'create or replace function public.platform_set_org_plan' },
    // P6-1: PP (ödeme sağlayıcısı çekirdeği) L'ye dayanır; çevrimiçi ödeme kilidi kapalı gelir; 05 veri varken durur
    { dir: 'supabase/ops/payment_provider/', pending: '20270531000001_payment_provider.sql', first: 'alter table public.platform_settings\n  add column if not exists accept_online_payments', fn: 'public.platform_apply_payment_event', hashFrom: 'create or replace function public.platform_apply_payment_event' },
    // P6-2: PX (elle dönem uzatma) PP'ye dayanır; yalnız fonksiyon ekler, 05 veri kaldırmaz
    { dir: 'supabase/ops/payment_extension/', pending: '20270607000001_payment_manual_extension.sql', first: 'create or replace function public.platform_extend_subscription(', fn: 'public.platform_extend_subscription', hashFrom: 'create or replace function public.platform_extend_subscription' },
    // M-01: SU (sosyal bağlantı şeması) yalnız tetikleyici ekler; mevcut veri değişmez, 05 veri kaldırmaz
    { dir: 'supabase/ops/social_url_scheme/', pending: '20270614000002_social_url_scheme.sql', first: 'create or replace function public.organization_settings_social_url_guard()', fn: 'public.organization_settings_social_url_guard', hashFrom: 'create or replace function public.organization_settings_social_url_guard' },
    // OP22 D-02 (KVKK): LN, anonimleştirilen müşterinin talep kayıp notunu siler; P2-A (customer_management) ve P2-B (sales_pipeline) ister
    { dir: 'supabase/ops/lead_note_anonymize/', pending: '20270614000001_lead_note_anonymize.sql', first: 'create or replace function public.leads_lost_note_scrub()', fn: 'public.leads_lost_note_scrub', hashFrom: 'create or replace function public.leads_lost_note_scrub' },
    // G-SEC-11 C-1: PF yalnız yetki değiştirir (gövde yok); 05 oturum kullanıcısının yürütme yetkisini geri verir
    { dir: 'supabase/ops/password_flag/', pending: '20270614000003_password_flag_server_only.sql', first: 'revoke execute on function public.clear_password_change_required()', fn: null, hashFrom: null },
    // G-SEC-11 C-2: PG kapıyı user_org_ids() içine koyar; 05 iki fonksiyonu 20260928000002 tanımına birebir döndürür (aşağıda)
    { dir: 'supabase/ops/password_flag_gate/', pending: '20270614000004_password_flag_db_gate.sql', first: 'create or replace function public.user_org_ids(', fn: 'public.user_org_ids', hashFrom: 'create or replace function public.user_org_ids(' },
    // KVKK: PM (form olayında IP özeti yok, denetimde e-posta maskeli) bağımsız
    { dir: 'supabase/ops/privacy_minimize/', pending: '20270614000005_privacy_minimize.sql', first: 'create or replace function public.property_events_contact_hash_drop()', fn: 'public.property_events_contact_hash_drop', hashFrom: 'create or replace function public.property_events_contact_hash_drop' },
    // PD: "Fiyat düştü" yalnız yayındaki gerçek düşüşte; 05 iki fonksiyonu v2 tanımına birebir döndürür
    { dir: 'supabase/ops/price_drop_rule/', pending: '20270614000006_price_drop_rule.sql', first: 'alter table public.properties\n  add column if not exists price_previous_currency', fn: 'public.properties_before_write', hashFrom: 'create or replace function public.properties_before_write' },
    // TP: denemede paket değişikliği tek işlemde; yalnız fonksiyon ekler, 05 veri kaldırmaz
    { dir: 'supabase/ops/trial_plan_change/', pending: '20270614000007_trial_plan_change.sql', first: 'create or replace function public.platform_change_trial_plan(', fn: 'public.platform_change_trial_plan', hashFrom: 'create or replace function public.platform_change_trial_plan' },
    // SR: sunumdan gelen randevu isteği bildirimi alan danışmana atanır; 05 fonksiyonu presentations tanımına birebir döndürür (aşağıda)
    { dir: 'supabase/ops/presentation_request_assign/', pending: '20270614000008_presentation_request_assign.sql', first: 'create or replace function public.present_request_appointment(', fn: 'public.present_request_appointment', hashFrom: 'create or replace function public.present_request_appointment(' },
    // LX: yalnız indeks (gövde yok); tanımlar 01, 03 ve 04'te birebir (aşağıda)
    { dir: 'supabase/ops/list_indexes/', pending: '20270614000009_list_indexes.sql', first: 'create index if not exists properties_org_updated_idx', fn: null, hashFrom: null },
    // TQ: yalnız görev okuma politikasının hızlı eşdeğeri; 05 politikayı task_scope tanımına birebir döndürür (aşağıda)
    { dir: 'supabase/ops/task_read_fast/', pending: '20270614000010_task_read_fast.sql', first: 'drop policy if exists tasks_read on public.tasks;', fn: null, hashFrom: null },
    // KG: konum gizliliği; 05 yaklaşık ilanları mahalle merkezine alır (aşağıda)
    { dir: 'supabase/ops/location_privacy/', pending: '20270615000001_location_privacy.sql', first: 'create unique index if not exists properties_id_org_key', fn: 'public.sync_public_location', hashFrom: 'create or replace function public.sync_public_location(' },
    // Form, CRM ve platform sınırları: her paketin 05'i önceki tanımları birebir kurar (aşağıda)
    { dir: 'supabase/ops/form_safety/', pending: '20270615000002_form_safety.sql', first: 'create or replace function public.submit_lead(', fn: 'public.submit_lead', hashFrom: 'create or replace function public.submit_lead(' },
    { dir: 'supabase/ops/crm_integrity/', pending: '20270615000003_crm_integrity.sql', first: 'create or replace function public.crm_claim_lead(', fn: 'public.crm_claim_lead', hashFrom: 'create or replace function public.crm_claim_lead(' },
    { dir: 'supabase/ops/platform_exposure/', pending: '20270615000004_platform_exposure.sql', first: 'create or replace function public.org_plan(', fn: 'public.org_plan', hashFrom: 'create or replace function public.org_plan(' },
    // KV: 81 il, 973 ilçe, Etimesgut ve Sincan mahalleleri; yalnız veri ve kapalı bir geri dönüş kaydı ekler, 05 kullanılmayan satırları siler
    { dir: 'supabase/ops/location_data/', pending: '20270616000001_location_data.sql', first: 'create table if not exists public.location_data_log (', fn: null, hashFrom: null },
    // BN: bildirim ayarı işlem kaydının iki satırı; 05 fonksiyonu 20260928000001 tanımına birebir döndürür (aşağıda)
    { dir: 'supabase/ops/notification_audit_fix/', pending: '20270616000002_notification_audit_fix.sql', first: 'create or replace function public.audit_notification_settings()', fn: 'public.audit_notification_settings', hashFrom: 'create or replace function public.audit_notification_settings' },
    // SD: iki okuma fonksiyonu; 05 ikisini önceki tanımına birebir döndürür (aşağıda)
    { dir: 'supabase/ops/site_visibility/', pending: '20270616000003_site_visibility.sql', first: 'create or replace function public.active_org_ids()', fn: 'public.active_org_ids', hashFrom: 'create or replace function public.active_org_ids()' },
    { dir: 'supabase/ops/location_places/', pending: '20270616000004_location_places.sql', first: 'alter table public.neighborhoods add column if not exists kind', fn: 'public.missing_neighborhood_reports_guard', hashFrom: 'create or replace function public.missing_neighborhood_reports_guard()' },
    // SO: "yalnız site ve ilan" kipi; 05 işaretli ofis varken durur
    { dir: 'supabase/ops/site_only/', pending: '20270617000001_site_only.sql', first: 'insert into public.feature_catalog (key, label, kind) values', fn: 'public.platform_set_site_only', hashFrom: 'create or replace function public.platform_set_site_only(' },
    // UT: elle uzatmanın türü, ödeme bilgisi ve düzeltmesi; türsüz eski fonksiyon oturuma kapanır, 05 türü yazılı uzatma varken durur
    { dir: 'supabase/ops/extension_type/', pending: '20270618000001_extension_type.sql', first: 'alter table public.subscription_payment_events\n  add column if not exists extension_type', fn: 'public.platform_extend_subscription_typed', hashFrom: 'create or replace function public.platform_extend_subscription_typed(' },
    // IK: havale iadesi, dönemi ileri alan plan / deneme yolları, platform yöneticisinin adı; 05 iade varken durur ve adları geri yazar
    { dir: 'supabase/ops/payment_refund/', pending: '20270619000001_payment_refund.sql', first: 'create table if not exists public.subscription_extension_refunds (', fn: 'public.platform_set_org_plan_typed', hashFrom: 'create or replace function public.platform_set_org_plan_typed(' },
    // IA: isteğe bağlı ilan bilgileri ve satılan ilanın 3. günün sonunda siteden kalkması; 05 dolu alan ya da düzeltilmiş gün varken durur
    { dir: 'supabase/ops/listing_fields/', pending: '20270620000001_listing_fields.sql', first: 'alter table public.properties\n  add column if not exists closed_on', fn: 'public.properties_closed_on', hashFrom: 'create or replace function public.properties_closed_on(' },
    // KS: yayında olmayan sitenin herkese açık ayarları ve ofis başına form sınırı; 05 iki fonksiyonu önceki tanımına birebir döndürür (aşağıda)
    { dir: 'supabase/ops/site_closed_guard/', pending: '20270621000001_site_closed_guard.sql', first: 'create or replace function public.public_tenant_settings(', fn: 'public.submit_lead', hashFrom: 'create or replace function public.submit_lead(' },
    // MN: 12 mahallenin noktası boşalır; eski değer yalnız veritabanındaki kayıtta durur, betiklerde koordinat yoktur (location-data.test)
    { dir: 'supabase/ops/neighborhood_points/', pending: '20270622000001_neighborhood_points.sql', first: 'create table if not exists public.neighborhood_points_log (', fn: null, hashFrom: null },
    // Aidat ve depozitonun para birimi: yalnız iki sütun; 05 ₺ dışında tutar varken durur
    { dir: 'supabase/ops/fee_currency/', pending: '20270623000001_fee_currency.sql', first: 'alter table public.properties\n  add column if not exists dues_currency', fn: null, hashFrom: null },
    // IV: ilanın videosu ve sanal turu; yalnız iki kısıtlı sütun, 05 dolu alan varken durur
    { dir: 'supabase/ops/listing_embeds/', pending: '20270624000001_listing_embeds.sql', first: 'alter table public.properties\n  add column if not exists video_ref', fn: null, hashFrom: null },
    // TR: tekrarlayan görev; 05 tekrarlayan görev varken durur, iki görev fonksiyonunu task_scope tanımına birebir döndürür (task-repeat.test)
    { dir: 'supabase/ops/task_repeat/', pending: '20270625000001_task_repeat.sql', first: 'alter table public.tasks\n  add column if not exists repeat_rule', fn: 'public.crm_set_task_status', hashFrom: 'create or replace function public.crm_set_task_status(' },
    // DRL: Talep Radar sayısından müşteri listesine (tek okuma fonksiyonu)
    { dir: 'supabase/ops/demand_radar_list/', pending: '20270626000001_demand_radar_list.sql', first: 'create or replace function public.crm_radar_customers(', fn: 'public.crm_radar_customers', hashFrom: 'create or replace function public.crm_radar_customers(' },
    // GO: konsoldaki "gerçek ofis" düğmesi; yalnız bir fonksiyon, konulmuş işaret 05'te kalır
    { dir: 'supabase/ops/real_office_console/', pending: '20270627000001_real_office_console.sql', first: 'create or replace function public.platform_set_real_office(', fn: 'public.platform_set_real_office', hashFrom: 'create or replace function public.platform_set_real_office(' },
    // 03b_validate.sql isteğe bağlı ayrı adım (VALIDATE tabloyu tarar); varsa aşağıda ayrıca denetlenir
    { dir: 'supabase/ops/company_name/', pending: '20261026000002_company_name_check.sql', first: 'alter table public.platform_settings drop constraint', fn: null, hashFrom: null, optional: ['03b_validate.sql'] },
  ];
  const files = ['01_preflight.sql', '02_save_state.sql', '03_apply.sql', '04_postflight.sql', '05_rollback.sql'];
  const noComments = (sql) => sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  const norm = (sql) => noComments(sql).replace(/\s+/g, ' ').trim();
  const code = (sql) => noComments(sql).replace(/'(?:[^']|'')*'/g, "''").trim();
  const md5 = (s) => createHash('md5').update(s.replace(/\s+/g, ' ').trim()).digest('hex');
  const prosrc = (sql, from) => sql.slice(sql.indexOf(from)).match(/as \$\$([\s\S]*?)\$\$;/)[1];
  const pendingOf = (rb) => read(`supabase/pending/${rb.pending}`);
  const bodyOf = (rb) => { const p = pendingOf(rb); return p.slice(p.indexOf(`\n${rb.first}`) + 1); }; // satır başı: başlıktaki yorumlu geri dönüş satırı gövde değildir
  // GERİ DÖNÜŞ başlığındaki SQL ifadeleri ("--   drop …;")
  const rollbackStatements = (rb) => {
    const p = pendingOf(rb);
    const block = p.slice(p.indexOf('GERİ DÖNÜŞ:'), p.indexOf('-- ====', p.indexOf('GERİ DÖNÜŞ:')));
    return [...block.matchAll(/^--\s+((?:drop|alter|grant|revoke)\b.*;)\s*$/gim)].map((m) => m[1]);
  };

  for (const rb of runbooks) {
    describe(rb.dir, () => {
      test('beş betik ve README var', () => {
        const present = readdirSync(new URL(rb.dir, root)).filter((f) => !(rb.optional ?? []).includes(f)).sort();
        assert.deepEqual(present, [...files, 'README.md'].sort());
        assert.ok(pendingOf(rb).includes(`\n${rb.first}`), 'pending gövdesi bulundu');
      });
      test('03 ve 05: tek işlem, lock_timeout 3s ve statement_timeout 30s', () => {
        for (const f of ['03_apply.sql', '05_rollback.sql']) {
          const sql = read(rb.dir + f);
          assert.match(sql, /^begin;\nset local lock_timeout = '3s';\nset local statement_timeout = '30s';$/m, f);
          assert.equal(sql.match(/^begin;$/gm)?.length, 1, `${f}: tek begin`);
          assert.equal(sql.match(/^commit;$/gm)?.length, 1, `${f}: tek commit`);
          assert.ok(sql.indexOf('begin;') < sql.indexOf('commit;'), `${f}: begin önce`);
        }
      });
      test('03 gövdesi pending dosyadaki ifadelerle aynı (yorum ve boşluk dışında)', () => {
        const apply = read(`${rb.dir}03_apply.sql`);
        const start = apply.indexOf(`-- ---- ${rb.pending.replace(/\.sql$/, '')}`);
        const end = apply.indexOf('-- ---- gövde sonu');
        assert.ok(start > 0 && end > start, 'gövde işaretleri var');
        const body = apply.slice(apply.indexOf('\n', start) + 1, end);
        assert.equal(norm(body), norm(bodyOf(rb)));
      });
      test('03 şema sürümünü ve nesne varlığını denetler, sürümü değiştirmez', () => {
        const sql = read(`${rb.dir}03_apply.sql`);
        assert.match(sql, /surum < '20261018000001'/);
        assert.match(sql, /raise exception 'DUR:/);
        assert.match(sql, /to_regprocedure\('public\.karay_schema_version\(\)'\)/);
        assert.doesNotMatch(norm(sql), /function public\.karay_schema_version\(\)/);
      });
      test('01, 02 ve 04 tek bir okuyan ifade: yazma ifadesi yok', () => {
        for (const f of ['01_preflight.sql', '02_save_state.sql', '04_postflight.sql']) {
          const c = code(read(rb.dir + f));
          assert.match(c, /^(with|select)\b/i, `${f}: with/select ile başlar`);
          assert.equal(c.match(/;/g)?.length, 1, `${f}: tek ifade`);
          assert.ok(c.endsWith(';'), `${f}: ifade sonda biter`);
          assert.doesNotMatch(c, /\b(begin|commit|insert|update|delete|alter|create|drop|grant|revoke|truncate|do|set|notify|call|execute)\b/i, `${f}: yazma ifadesi yok`);
          assert.doesNotMatch(c, /\bxpath\(/, `${f}: değerler xmltable ile okunur`);
          assert.doesNotMatch(c, /''::reg(procedure|class)\b/, `${f}: nesne adı sabit dönüşümle çözülmez`);
        }
      });
      test('hiçbir dosya enforce_subscription_limits değerini true yapmaz', () => {
        for (const f of [...files, 'README.md']) {
          assert.doesNotMatch(read(rb.dir + f), /enforce_subscription_limits\s*(=|:=|\bto\b)\s*('?(true|t|on|1)'?)(?![a-z_])/i, f);
        }
      });
      test('05 pending dosyanın GERİ DÖNÜŞ başlığındaki her ifadeyi içerir', () => {
        const stmts = rollbackStatements(rb);
        assert.ok(stmts.length >= 1, 'geri dönüş ifadeleri bulundu');
        const rollback = norm(read(`${rb.dir}05_rollback.sql`));
        for (const s of stmts) assert.ok(rollback.includes(norm(s)), `05'te yok: ${s}`);
      });
      test('04 ve 03 gövde özeti (md5) pending dosyadaki fonksiyonla aynı', () => {
        if (!rb.hashFrom) return; // yalnızca kısıt: fonksiyon gövdesi yok
        const hash = md5(prosrc(pendingOf(rb), rb.hashFrom));
        assert.ok(read(`${rb.dir}04_postflight.sql`).includes(`'${hash}'`), '04 özeti');
        if (rb.fn === 'public.org_plan') assert.ok(read(`${rb.dir}03_apply.sql`).includes(`'${hash}'`), '03 özeti');
      });
    });
  }

  test('media_quota_lock: tetikleyici adı media_assets_org\'dan sonra sıralanır; 03/04 tek tetikleyici, definer, boş search_path, yetki denetler', () => {
    const pending = read('supabase/pending/20261026000001_media_quota_lock.sql');
    const name = pending.match(/create trigger (\w+)\s+before insert on public\.media_assets/)[1];
    assert.ok(name > 'media_assets_org', 'ada göre media_assets_org\'dan sonra');
    for (const f of ['03_apply.sql', '04_postflight.sql']) {
      const sql = read(`supabase/ops/media_quota_lock/${f}`);
      assert.match(sql, new RegExp(`'${name}'`), `${f}: tetikleyici adı`);
      assert.match(sql, /prosecdef/, `${f}: security definer`);
      assert.match(sql, /search_path=""/, `${f}: boş search_path`);
      assert.match(sql, /r\.rolname in \('anon', 'authenticated', 'service_role'\)/, `${f}: yetki`);
      assert.match(sql, /media_assets_org/, `${f}: sıra denetimi`);
    }
    const pre = read('supabase/ops/media_quota_lock/01_preflight.sql');
    assert.match(pre, /DUR: quota_lock\/03_apply\.sql henüz uygulanmamış/);
    assert.match(pre, /20261018000001/);
    assert.doesNotMatch(pre, /organization_id::text|\bname\b/i, 'kurum kimliği/adı seçilmez');
  });
  test('company_name: düzenli ifade pending ile birebir (01, 03, 04); 03b yalnızca VALIDATE; 03 NOT VALID', () => {
    const pending = read('supabase/pending/20261026000002_company_name_check.sql');
    const regex = pending.match(/check \(company_name !~ (E'.*?')\)/)[1];
    for (const f of ['01_preflight.sql', '03_apply.sql', '04_postflight.sql']) {
      assert.ok(read(`supabase/ops/company_name/${f}`).includes(regex), `${f}: düzenli ifade`);
    }
    assert.match(norm(read('supabase/ops/company_name/03_apply.sql')), /not valid;/);
    assert.doesNotMatch(code(read('supabase/ops/company_name/03_apply.sql')), /validate constraint/i);
    assert.match(read('supabase/ops/company_name/01_preflight.sql'), /DUR: /);
    const v = read('supabase/ops/company_name/03b_validate.sql');
    assert.match(v, /^begin;\nset local lock_timeout = '3s';\nset local statement_timeout = '30s';$/m);
    const stmts = code(v).split(';').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    assert.deepEqual(stmts, [
      'begin',
      "set local lock_timeout = ''",
      "set local statement_timeout = ''",
      'alter table public.platform_settings validate constraint platform_settings_company_name_plain',
      'commit',
    ]);
  });
  test('media_storage_slots: B kapısı ve TRIGGER hakkı (01, 03); B\'nin 05\'i C varken durur; 05 v2 politikalarını birebir kurar; provada', () => {
    const pre = read('supabase/ops/media_storage_slots/01_preflight.sql');
    assert.match(pre, /DUR: apply B first/);
    assert.match(pre, /has_table_privilege\(current_user, 'storage\.objects', 'trigger'\)/);
    const apply = read('supabase/ops/media_storage_slots/03_apply.sql');
    assert.match(apply, /raise exception 'DUR: apply B first/);
    assert.match(apply, /has_table_privilege\(current_user, 'storage\.objects', 'trigger'\)/);
    assert.match(read('supabase/ops/media_privileges/05_rollback.sql'), /media_storage_slot_guard[\s\S]*DUR: önce C geri alınır/);
    // 05, dört politikayı 20260926000008_v2_storage.sql'deki tanımıyla birebir yeniden kurar
    const v2 = read('supabase/migrations/20260926000008_v2_storage.sql');
    const rollback = norm(read('supabase/ops/media_storage_slots/05_rollback.sql'));
    for (const name of ['media_originals_insert', 'media_originals_update', 'media_insert', 'media_update']) {
      const def = v2.slice(v2.indexOf(`create policy "${name}"`)).match(/^[\s\S]*?\);/)[0];
      assert.ok(rollback.includes(norm(def)), `05: ${name} birebir`);
    }
    assert.match(read('scripts/rehearse-runbooks.sh'), /RUNBOOKS=\([^)]*media_privileges media_storage_slots media_stray_sweep media_size_guard tenant_member_guard license_no pilot_trial_end org_setup tenant_hardening platform_admin_mfa subscription_entitlements feature_matrix customer_management sales_pipeline search_criteria tasks_today calendar_digest activity_integrity crm_analytics customer_assign match_core assignment_scope match_events presentations task_scope member_admin_guard task_notify_scope privilege_cleanup member_invites demand_radar demand_radar_gap subscription_term payment_provider payment_extension lead_note_anonymize social_url_scheme password_flag password_flag_gate privacy_minimize price_drop_rule trial_plan_change presentation_request_assign list_indexes task_read_fast location_privacy form_safety crm_integrity platform_exposure location_data notification_audit_fix site_visibility location_places site_only extension_type payment_refund listing_fields site_closed_guard neighborhood_points fee_currency listing_embeds task_repeat demand_radar_list real_office_console\)/);
    // PR #80 O-3: PP, ST uygulanmamışsa 01 (8. satır) ve 03'te durur (okuma kuralı aal2 süper yönetici + billing.manage olmalı)
    for (const f of ['01_preflight.sql', '03_apply.sql']) {
      const sql = read(`supabase/ops/payment_provider/${f}`);
      assert.match(sql, /platform_set_org_plan\(uuid,text,public\.subscription_status,timestamp with time zone\)/, f);
      assert.match(sql, /SELECT session_aal\(\) AS session_aal\) = ''aal2''::text\)\) OR \(organization_id IN \( SELECT user_org_ids\(''billing\.manage''::text\)/, f);
      assert.match(sql, /DUR: önce subscription_term runbook''u \(ST\)/, f);
    }
    assert.doesNotMatch(read('supabase/pending/20270531000001_payment_provider.sql'), /20270412000001_subscription_term/, 'yanlış dosya adı');
    assert.ok(read('scripts/rehearse-runbooks.sh').indexOf('subscription_term payment_provider') > 0, 'prova sırası ST → PP');
    // ST (PR #80 O-3): P6 ödeme çekirdeği (PP) kuruluysa abonelik döneminin 05'i durur (PP, ST okuma kuralını varsayar)
    assert.match(read('supabase/ops/subscription_term/05_rollback.sql'), /to_regclass\('public\.org_billing_profiles'\) is not null[\s\S]*raise exception 'DUR: payment_provider \(P6 ödeme çekirdeği\) kurulu[\s\S]*drop function if exists public\.platform_set_org_plan/);
    // P5-3: boşluk (DRG) varken DR'nin 05'i durur (DRG, DR yardımcılarını kullanır)
    assert.match(read('supabase/ops/demand_radar/05_rollback.sql'), /crm_radar_gap\(uuid,jsonb\)'\) is not null then\s+raise exception 'DUR: önce demand_radar_gap geri alınır/);
    {
      // Veri koruması önce: ofise özel hak DUR'u boşluk DUR'undan önce gelir (rehearse-runbooks guard_check bunu bekler)
      const rb = read('supabase/ops/demand_radar/05_rollback.sql');
      assert.ok(rb.indexOf('ofise özel analytics.demand hakkı var') < rb.indexOf('önce demand_radar_gap geri alınır'), 'demand_radar/05 DUR sırası');
    }
    // P5-3: boşluk varken KARAYS Match geri dönüşleri de durur (boşluk _crm_match_pairs kullanır); match_events'te veri korumasından SONRA
    for (const rb of ['match_core', 'match_events']) {
      assert.match(read(`supabase/ops/${rb}/05_rollback.sql`), /crm_radar_gap\(uuid,jsonb\)'\) is not null then\s+raise exception 'DUR: önce demand_radar_gap geri alınır/, rb);
    }
    const me5 = read('supabase/ops/match_events/05_rollback.sql');
    assert.ok(me5.indexOf('DUR: eşleşme olayı') < me5.indexOf('DUR: önce demand_radar_gap'), 'veri DUR iletisi önce (prova guard_check)');
    // KI-42: E varken C'nin 05'i durur (E, C'nin bakım penceresi tablosunu okur)
    assert.match(read('supabase/ops/media_storage_slots/05_rollback.sql'), /media_storage_size_guard[\s\S]*DUR: önce E geri alınır[\s\S]*drop trigger if exists media_storage_slot_guard/);
    assert.match(read('supabase/ops/media_size_guard/01_preflight.sql'), /DUR: apply C first/);
    assert.match(read('supabase/ops/media_size_guard/03_apply.sql'), /has_table_privilege\(current_user, 'storage\.objects', 'trigger'\)/);
  });
  test('quota_lock: yetkiler anon/authenticated/PUBLIC için kapalı denetlenir (03 ve 04)', () => {
    for (const f of ['03_apply.sql', '04_postflight.sql']) {
      assert.match(read(`supabase/ops/quota_lock/${f}`), /r\.rolname in \('anon', 'authenticated'\)/, f);
    }
  });
  test('ops02: quota_lock\'tan sonra uygulanır (03 ve 01 aa_quota_lock eksikse DUR)', () => {
    assert.match(read('supabase/ops/ops02_limits/03_apply.sql'), /aa_quota_lock eksik[^\n]*quota_lock\/03_apply\.sql/);
    assert.match(read('supabase/ops/ops02_limits/01_preflight.sql'), /DUR: quota_lock\/03_apply\.sql henüz uygulanmamış/);
  });
  test('password_flag_gate 05: iki fonksiyon, onları SON tanımlayan migration\'dan birebir geri kurulur; pending yalnız bayrak koşulunu ekler', () => {
    const rollback = norm(read('supabase/ops/password_flag_gate/05_rollback.sql'));
    const pending = read('supabase/pending/20270614000004_password_flag_db_gate.sql');
    const defOf = (src, name) => src.slice(src.lastIndexOf(`create or replace function public.${name}(`)).match(/^[\s\S]*?\n\$\$;/)[0];
    for (const [name, added] of [
      ['user_org_ids', ' and not exists ( select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.password_change_required )'],
      ['set_require_admin_mfa', ' or exists ( select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.password_change_required )'],
    ]) {
      const last = migrations.filter((f) => read(`supabase/migrations/${f}`).includes(`create or replace function public.${name}(`)).at(-1);
      assert.equal(last, '20260928000002_stage3_mfa.sql', `${name}: son tanımlayan migration değişti, 05'i güncelleyin`);
      const others = readdirSync(new URL('supabase/pending/', root)).filter((f) => f !== '20270614000004_password_flag_db_gate.sql' && read(`supabase/pending/${f}`).includes(`create or replace function public.${name}(`));
      assert.deepEqual(others, [], `${name}: başka bekleyen dosya da tanımlıyor`);
      const old = norm(defOf(read(`supabase/migrations/${last}`), name));
      assert.ok(rollback.includes(old), `${name}: 05 birebir`);
      const next = norm(defOf(pending, name));
      assert.ok(next.includes(added), `${name}: bayrak koşulu`);
      assert.equal(next.replace(added, ''), old, `${name}: bayrak koşulu dışında fark yok`);
    }
  });
  test('ops02 05: org_plan, onu SON tanımlayan migration\'dan birebir geri kurulur; sütun sonra silinir', () => {
    const last = migrations.filter((f) => /create or replace function public\.org_plan\(/.test(read(`supabase/migrations/${f}`))).at(-1);
    assert.equal(last, '20260930000002_site_builder.sql', 'son tanımlayan migration değişti: 05\'i güncelleyin');
    const src = read(`supabase/migrations/${last}`);
    const def = src.slice(src.lastIndexOf('create or replace function public.org_plan(')).match(/^[\s\S]*?\n\$\$;/)[0];
    const rollback = read('supabase/ops/ops02_limits/05_rollback.sql');
    assert.ok(norm(rollback).includes(norm(def)), 'tanım birebir');
    assert.match(rollback, new RegExp(`'${md5(prosrc(src, 'create or replace function public.org_plan('))}'`), 'özet');
    assert.ok(rollback.indexOf('create or replace function public.org_plan') < rollback.indexOf('drop column if exists enforce_subscription_limits'));
  });
  test('price_drop_rule: 05 iki fonksiyonu SON tanımlayan migration\'dan birebir kurar; 01 ve 03 aynı özetleri kapı olarak kullanır', () => {
    const rollback = norm(read('supabase/ops/price_drop_rule/05_rollback.sql'));
    for (const [fn, expected] of [['properties_before_write', '20260926000003_v2_properties.sql'], ['audit_changed_fields', '20260926000006_v2_audit.sql']]) {
      const head = `create or replace function public.${fn}(`;
      const last = migrations.filter((f) => read(`supabase/migrations/${f}`).includes(head)).at(-1);
      assert.equal(last, expected, 'son tanımlayan migration değişti: 05\'i güncelleyin');
      const others = readdirSync(new URL('supabase/pending/', root)).filter((f) => read(`supabase/pending/${f}`).includes(head));
      assert.deepEqual(others, ['20270614000006_price_drop_rule.sql'], 'başka bekleyen dosya aynı fonksiyonu değiştiriyor: 05 ve özetler gözden geçirilmeli');
      const src = read(`supabase/migrations/${last}`);
      assert.ok(rollback.includes(norm(src.slice(src.lastIndexOf(head)).match(/^[\s\S]*?\n\$\$;/)[0])), `${fn}: tanım birebir`);
      const before = md5(prosrc(src, head));
      const now = md5(prosrc(read('supabase/pending/20270614000006_price_drop_rule.sql'), head));
      for (const f of ['01_preflight.sql', '03_apply.sql']) {
        const sql = read(`supabase/ops/price_drop_rule/${f}`);
        assert.ok(sql.includes(`'${before}'`) && sql.includes(`'${now}'`), `${f}: ${fn} özetleri`);
      }
    }
  });
  test('list_indexes: 01, 03 ve 04 pending dosyadaki her indeksin tanımını birebir bekler; CONCURRENTLY yok; 05 hepsini kaldırır', () => {
    const pending = norm(read('supabase/pending/20270614000009_list_indexes.sql'));
    const list = [...pending.matchAll(/create index if not exists (\w+) on public\.(\w+) (\(.+?);/g)];
    assert.equal(list.length, 6);
    assert.equal(pending.match(/;/g).length, 6, 'pending dosyada indeksten başka ifade yok');
    assert.doesNotMatch(pending, /concurrently/i, 'işlem içinde çalışmaz');
    // pg_get_indexdef yazımı: koşul parantez içinde, büyük / küçük harf dışında aynı
    const def = ([, name, table, rest]) => `create index ${name} on public.${table} using btree ${rest.replace(/ where (.+)$/, ' where ($1)')}`;
    for (const f of ['01_preflight.sql', '03_apply.sql', '04_postflight.sql']) {
      const sql = read(`supabase/ops/list_indexes/${f}`).toLowerCase();
      for (const m of list) assert.ok(sql.includes(`'${def(m)}'`), `${f}: ${m[1]}`);
    }
    const rollback = norm(read('supabase/ops/list_indexes/05_rollback.sql'));
    for (const m of list) assert.ok(rollback.includes(`drop index if exists public.${m[1]};`), m[1]);
    // Kilitler baştan ve fotoğraf silmenin sırasıyla (media_assets → properties) alınır; ters sıra 40P01 verir (davranış: rehearse-runbooks.sh)
    assert.match(
      norm(read('supabase/ops/list_indexes/03_apply.sql')),
      /^begin; set local lock_timeout = '3s'; set local statement_timeout = '30s'; lock table public\.media_assets, public\.properties, public\.audit_logs in share mode; do \$koruma\$/,
    );
  });
  test('notification_audit_fix: özgün tanımdan yalnız iki satır değişir; yetki, tetikleyici, tablo ve veri ifadesi yok; 05 özgün tanımı birebir kurar', () => {
    const def = (sql) => { const i = sql.indexOf('\ncreate or replace function public.audit_notification_settings()') + 1; return sql.slice(i, sql.indexOf('$$;', i) + 3); };
    const eski = def(read('supabase/migrations/20260928000001_stage3_notifications.sql')).split('\n');
    const pending = read('supabase/pending/20270616000002_notification_audit_fix.sql');
    const yeni = def(pending).split('\n');
    assert.equal(yeni.length, eski.length);
    const farkli = yeni.filter((l, i) => l !== eski[i]);
    assert.equal(farkli.length, 2);
    for (const l of farkli) assert.match(l, /array_append\(v_fields, 'notify_(new_lead|emails)'\); end if;$/);
    assert.equal(norm(pending), norm(yeni.join('\n')), 'dosyada başka ifade yok');
    assert.ok(read('supabase/ops/notification_audit_fix/05_rollback.sql').includes(eski.join('\n')), '05 özgün tanım');
  });
  test('subscription_entitlements: 03 ve 05, SD uygulanmışken durur; 05\'te veri koruması önce gelir (guard_check bunu bekler)', () => {
    assert.match(read('supabase/ops/subscription_entitlements/03_apply.sql'), /site_status%'\) then\s+raise exception 'DUR: site_visibility/);
    const geri = read('supabase/ops/subscription_entitlements/05_rollback.sql');
    assert.ok(geri.indexOf('DUR: ödeme olayı') > 0 && geri.indexOf('DUR: ödeme olayı') < geri.indexOf('DUR: önce site_visibility'));
  });
  test('site_closed_guard ve listing_fields: 05 değişen fonksiyonları yürürlükteki tanımıyla birebir kurar; iki paket ortak fonksiyon yazmaz', () => {
    const adlar = (sql) => [...noComments(sql).matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    const def = (sql, ad) => { const i = `\n${sql}`.indexOf(`\ncreate or replace function public.${ad}(`); assert.ok(i >= 0, ad); return sql.slice(i, sql.indexOf('$$;', i) + 3); };
    const paket = {
      site_closed_guard: { public_tenant_settings: 'supabase/migrations/20260929000001_platform_owner_isolation.sql', submit_lead: 'supabase/pending/20270615000002_form_safety.sql' },
      listing_fields: Object.fromEntries(['get_public_collection', '_present_item_ok', 'present_get'].map((ad) => [ad, 'supabase/pending/20270301000001_presentations.sql'])),
    };
    for (const [ad, kaynak] of Object.entries(paket)) {
      const geri = read(`supabase/ops/${ad}/05_rollback.sql`);
      assert.deepEqual(adlar(geri).sort(), Object.keys(kaynak).sort(), ad);
      for (const [fn, dosya] of Object.entries(kaynak)) assert.equal(norm(def(geri, fn)), norm(def(read(dosya), fn)), fn);
    }
    // Birlikte bekleyen beş paketin hiçbiri ötekinin fonksiyonunu yazmaz: her sırada geri alma doğru tanımı bırakır
    const bekleyen = ['20270617000001_site_only', '20270618000001_extension_type', '20270619000001_payment_refund', '20270620000001_listing_fields', '20270621000001_site_closed_guard'].flatMap((f) => adlar(read(`supabase/pending/${f}.sql`)));
    const ortak = bekleyen.filter((x, i) => bekleyen.indexOf(x) !== i);
    assert.deepEqual(ortak, []);
  });
  test('presentations: listing_fields kuruluyken 03 ve parçaları hiçbir şey yazmadan durur', () => {
    const dir = 'supabase/ops/presentations/';
    const yazan = readdirSync(new URL(dir, root)).filter((f) => /^03_/.test(f) && /create or replace function public\.(get_public_collection|_present_item_ok|present_get)\(/.test(read(dir + f)));
    assert.deepEqual(yazan.sort(), ['03_apply.sql', '03_parca_2.sql', '03_parca_3.sql']);
    for (const f of [...yazan, '03_parca_1.sql']) {
      const sql = read(dir + f);
      const kapi = sql.indexOf("if to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null then");
      assert.ok(kapi > 0 && kapi < sql.search(/^(alter table|create )/m), f);
      assert.match(sql.slice(kapi, kapi + 300), /raise exception 'DUR: listing_fields kurulu/, f);
    }
  });
  test('site_visibility: 05 iki fonksiyonu yürürlükteki tanımıyla kurar; dosyada başka ifade yok', () => {
    const def = (sql, ad) => { const i = `\n${sql}`.indexOf(`\ncreate or replace function public.${ad}(`); return sql.slice(i, sql.indexOf('$$;', i) + 3); };
    const pending = read('supabase/pending/20270616000003_site_visibility.sql');
    const geri = read('supabase/ops/site_visibility/05_rollback.sql');
    const kaynak = { active_org_ids: 'supabase/pending/20261207000001_subscription_entitlements.sql', public_site_config: 'supabase/migrations/20260930000002_site_builder.sql' };
    for (const [ad, dosya] of Object.entries(kaynak)) assert.equal(norm(def(geri, ad)), norm(def(read(dosya), ad)), ad);
    assert.equal(norm(pending), norm(Object.keys(kaynak).map((ad) => def(pending, ad)).join('\n')));
  });
  test('task_read_fast: 05 politikayı task_scope tanımından birebir kurar; 01, 03 ve 04 görünürlük fonksiyonlarının güncel özetlerini kapı olarak kullanır', () => {
    const ts = read('supabase/pending/20270308000001_task_scope.sql');
    const at = ts.indexOf('create policy tasks_read');
    const old = ts.slice(at, ts.indexOf(');\n\n', at) + 2);
    assert.ok(norm(read('supabase/ops/task_read_fast/05_rollback.sql')).includes(norm(old)), 'tanım birebir');
    for (const name of ['crm_task_visible_for', 'crm_customer_visible', 'crm_customer_linked', 'crm_linked_customer_ids']) {
      const head = `create or replace function public.${name}(`;
      const from = readdirSync(new URL('supabase/pending/', root)).filter((f) => read(`supabase/pending/${f}`).includes(`\n${head}`)).sort();
      assert.equal(from.length, 1, `${name}: birden çok bekleyen dosya tanımlıyor; eşdeğerlik ve özetler gözden geçirilmeli`);
      const hash = md5(prosrc(read(`supabase/pending/${from[0]}`), `\n${head}`));
      for (const f of ['01_preflight.sql', '03_apply.sql', '04_postflight.sql']) assert.ok(read(`supabase/ops/task_read_fast/${f}`).includes(`'${hash}'`), `${f}: ${name} özeti`);
    }
  });
  test('task_read_fast: politikalar parça aramayla değil özetle tanınır; 01, 03 ve 04 aynı ölçütü, 05 aynı tasks_read ölçütünü kullanır', () => {
    // Özetlerin veritabanındaki gerçek politikalarla eşleştiğini ve bozuk durumlarda DUR / HATA verildiğini rehearse-runbooks.sh sınar
    const sql = Object.fromEntries(files.map((f) => [f, norm(read(`supabase/ops/task_read_fast/${f}`))]));
    const pick = (f, re) => {
      const all = [...sql[f].matchAll(re)].map((m) => m[0]);
      assert.ok(all.length >= 1, `${f}: ölçüt bulundu`);
      assert.equal(new Set(all).size, 1, `${f}: ölçüt dosya içinde tek`);
      return all[0];
    };
    const state = /coalesce\(\(select case when p\.cmd <> 'SELECT' or p\.permissive <> 'PERMISSIVE' or p\.roles <> array\['authenticated'\]::name\[\] then .*?'tasks_read'\), 'yok'\)/g;
    const customers = /\(coalesce\(\(select c\.relrowsecurity from pg_class c where c\.oid = to_regclass\('public\.customers'\)\), false\) and .*?customers_read:PERMISSIVE:SELECT:\{authenticated\}:[0-9a-f]{32}'\)/g;
    const gates = ['01_preflight.sql', '03_apply.sql', '04_postflight.sql'];
    for (const f of [...gates, '05_rollback.sql']) {
      assert.doesNotMatch(sql[f], /\bqual (not )?i?like\b/i, `${f}: koşul parça aramayla tanınmaz`);
      assert.equal(pick(f, state), pick('01_preflight.sql', state), `${f}: tasks_read ölçütü`);
      assert.ok(sql[f].includes("coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.tasks')), false)"), `${f}: tasks RLS`);
    }
    assert.equal(pick('01_preflight.sql', state).match(/= '[0-9a-f]{32}' then 'T[SQ]'/g)?.length, 2, 'iki bilinen tanım: TS ve TQ');
    for (const f of gates) assert.equal(pick(f, customers), pick('01_preflight.sql', customers), `${f}: customers ölçütü`);
    const rehearse = read('scripts/rehearse-runbooks.sh');
    for (const s of ['or true', 'elle sikilastirilmis', 'crm_scope degismis', 'tasks tablosunda RLS kapali']) assert.ok(rehearse.includes(s), `prova: ${s}`);
  });
  test('presentation_request_assign: 05 fonksiyonu presentations tanımından birebir kurar; 01, 03 ve 05 iki özeti kapı olarak kullanır', () => {
    const head = 'create or replace function public.present_request_appointment(';
    const others = readdirSync(new URL('supabase/pending/', root)).filter((f) => read(`supabase/pending/${f}`).includes(`\n${head}`)).sort();
    assert.deepEqual(others, ['20270301000001_presentations.sql', '20270614000008_presentation_request_assign.sql']);
    const [before, now] = others.map((f) => read(`supabase/pending/${f}`));
    const def = before.slice(before.indexOf(`\n${head}`) + 1).match(/^[\s\S]*?\n\$\$;/)[0];
    assert.ok(norm(read('supabase/ops/presentation_request_assign/05_rollback.sql')).includes(norm(def)), 'tanım birebir');
    for (const f of ['01_preflight.sql', '03_apply.sql', '05_rollback.sql']) {
      const sql = read(`supabase/ops/presentation_request_assign/${f}`);
      for (const src of [before, now]) assert.ok(sql.includes(`'${md5(prosrc(src, `\n${head}`))}'`), f);
    }
  });
  test('location_privacy: 05 yaklaşık ilanları mahalle merkezine alır, ada / parsel kapalı kalır; 01 ve 03 iki sürümü tanır', () => {
    const back = norm(read('supabase/ops/location_privacy/05_rollback.sql'));
    assert.doesNotMatch(back, /_location_anchor\(p_|create or replace function public\.sync_public_location|drop table if exists public\.property_parcels|set block_no = [a-z]/i);
    assert.match(back, /p_precision <> 'exact' then/, 'yaklaşık gösterim mahalle merkezine düşer');
    const head = 'create or replace function public.sync_public_location(';
    for (const src of ['supabase/migrations/20260926000003_v2_properties.sql', 'supabase/pending/20270615000001_location_privacy.sql']) {
      const hash = md5(prosrc(read(src), head));
      for (const f of ['01_preflight.sql', '03_apply.sql']) assert.ok(read(`supabase/ops/location_privacy/${f}`).includes(`'${hash}'`), `${f}: ${src}`);
    }
    assert.match(read('supabase/ops/location_privacy/README.md'), /mahalle merkezine alır/i);
  });
  test('20270615… paketleri: 05 her fonksiyonu SON önceki tanımından birebir kurar; 01 ve 03 iki özeti kapı olarak kullanır', () => {
    const packs = {
      'form_safety|20270615000002_form_safety.sql': {
        submit_lead: 'migrations/20260926000007_v2_security.sql', submit_search_request: 'pending/20261222000001_search_criteria.sql',
        submit_platform_lead: 'migrations/20261002000001_karay_platform.sql', auth_password_reset_allowed: 'migrations/20261010000001_password_reset_requests.sql',
      },
      'crm_integrity|20270615000003_crm_integrity.sql': {
        crm_claim_lead: 'pending/20261209000001_customer_management.sql', crm_customer_system_columns_guard: 'pending/20261209000001_customer_management.sql',
        organization_members_target_guard: 'pending/20261108000002_tenant_member_guard.sql',
      },
      'platform_exposure|20270615000004_platform_exposure.sql': { org_plan: 'pending/20261025000002_ops02_subscription_limits.sql' },
    };
    // Sonraki paketlerin bilerek yeniden yazdığı fonksiyon (o paketin 05'i buradaki tanıma döner; yukarıdaki site_closed_guard sınaması)
    const sonra = { submit_lead: ['pending/20270621000001_site_closed_guard.sql'] };
    const all = [...migrations.map((f) => `migrations/${f}`), ...readdirSync(new URL('supabase/pending/', root)).sort().map((f) => `pending/${f}`)];
    for (const [key, fns] of Object.entries(packs)) {
      const [name, pending] = key.split('|');
      for (const [fn, source] of Object.entries(fns)) {
        const head = `create or replace function public.${fn}(`;
        const defs = all.filter((f) => read(`supabase/${f}`).includes(`\n${head}`));
        const ek = sonra[fn] ?? [];
        assert.deepEqual(defs.slice(-2 - ek.length), [source, `pending/${pending}`, ...ek], `${fn}: önceki tanım değişti ya da sonradan yeniden tanımlandı`);
        const src = read(`supabase/${source}`);
        const def = src.slice(src.lastIndexOf(`\n${head}`) + 1).match(/^[\s\S]*?\n\$\$;/)[0];
        assert.ok(norm(read(`supabase/ops/${name}/05_rollback.sql`)).includes(norm(def)), `${fn}: tanım birebir`);
        for (const f of ['01_preflight.sql', '03_apply.sql']) {
          const sql = read(`supabase/ops/${name}/${f}`);
          for (const d of [def, read(`supabase/pending/${pending}`)]) assert.ok(sql.includes(`'${md5(prosrc(d, head))}'`), `${name}/${f}: ${fn}`);
        }
      }
      assert.match(read(`supabase/ops/${name}/README.md`), /geri açar/i, `${name}: README geri almanın etkisini söyler`);
    }
  });
});

for (const [name, marker] of [
  ['tasks_today', '-- ---- 20261229000001_tasks_today ---------------------------------------------------\n'],
  ['calendar_digest', '-- ---- 20270105000001_calendar_digest ------------------------------------------------\n'],
  ['crm_analytics', '-- ---- 20270115000002_crm_analytics ------------------------------------------------\n'],
  ['match_events', '-- ---- 20270222000001_match_events ------------------------------------------------\n'],
  ['presentations', '-- ---- 20270301000001_presentations ------------------------------------------------\n'],
  ['demand_radar', '-- ---- 20270510000001_demand_radar ------------------------------------------------\n'],
  ['demand_radar_gap', '-- ---- 20270517000001_demand_radar_gap ------------------------------------------------\n'],
]) describe(`LR-14b ${name}: telefon için parçalı 03 (SQL Editor büyük dosyada donar)`, () => {
  const dir = `supabase/ops/${name}/`;
  const parts = readdirSync(new URL(dir, root))
    .filter((f) => /^03_parca_\d+\.sql$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const strip = (sql) => sql.replace(/\s+/g, ' ').trim();
  test('her parça ≤ 12 KB, tek işlem; son parça bütünlük kontrolü yapar', () => {
    assert.ok(parts.length >= 2);
    parts.forEach((f, i) => {
      const sql = read(dir + f);
      assert.ok(Buffer.byteLength(sql) <= 12 * 1024, `${f}: ${Buffer.byteLength(sql)} bayt`);
      assert.match(sql, /^begin;\nset local lock_timeout = '3s';\nset local statement_timeout = '30s';$/m, f);
      assert.equal(sql.match(/^begin;$/gm)?.length, 1, `${f}: tek begin`);
      assert.equal(sql.match(/^commit;$/gm)?.length, 1, `${f}: tek commit`);
      if (i === 0) assert.match(sql, /do \$koruma\$/, 'ilk parça ön koşul kapısı');
      else assert.match(sql, new RegExp(`önce PARÇA ${i} çalıştırılmalı`), `${f}: sıra denetimi`);
      if (i === parts.length - 1) assert.match(sql, /do \$kontrol\$/, 'son parça bütünlük kontrolü');
    });
  });
  test('parçaların gövdeleri sırayla birleşince 03 gövdesiyle birebir aynı', () => {
    const between = (sql, a, b) => sql.slice(sql.indexOf(a) + a.length, b ? sql.indexOf(b) : undefined);
    const full = read(dir + '03_apply.sql');
    const fullBody = between(full, marker, '-- ---- gövde sonu');
    const joined = parts
      .map((f, i) => {
        const sql = read(dir + f);
        const start = i === 0 ? sql.indexOf('$koruma$;\n') + '$koruma$;\n'.length : sql.indexOf('end $sira$;\n') + 'end $sira$;\n'.length;
        const end = i === parts.length - 1 ? sql.indexOf('do $kontrol$') : sql.lastIndexOf('commit;');
        return sql.slice(start, end);
      })
      .join('\n');
    assert.equal(strip(joined), strip(fullBody));
  });
});
