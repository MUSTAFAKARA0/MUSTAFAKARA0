/**
 * OP22 H · PX (elle dönem uzatma) ve PC (yetki temizliği) için ek veritabanı testleri. Mevcut PX-01…18 ve PV-01…07'nin
 * kapsamadığı dört nokta; gerçek (yerel / CI) Supabase'e karşı, kendi geçici kurumlarını (pxe-*) oluşturur ve siler.
 *
 *   PXE-01  SQL Editor yolu: doğrudan veritabanı oturumu (postgres, JWT yok) PX'i çağıramaz → 'forbidden' (42501); satır yok.
 *           Süper kullanıcı EXECUTE iznini atlar; ret yalnız PX'in kendi is_super_admin() ∧ aal2 denetimine dayanır.
 *   PXE-02  denetim kaydının sahibi: 'subscription.extended' satırının actor_id'si uzatmayı yapan aal2 süper yönetici,
 *           hedefi uzatılan abonelik; ödeme olayının created_by'ı ile aynı kişi
 *   PCE-01  PC geri dönüşü sapmada güvenli durur: PC sonrası geniş yetkili yeni bir tablo varken 05 KONTROL ile işlemi
 *           bütünüyle geri alır (privilege_audit yerinde, yeniden verilen yetki kalmaz)
 *   PCE-02  "PC en son" sırası: bütün bekleyen dosyalar uygulanmışken 05 → 01 (DUR yok) → 03 → 04 (TAMAM) döngüsü çalışır;
 *           sonunda privilege_audit() boş (sonraki migration'lar sayı kapılarını bozmuyor)
 *
 * psql gerektirir (DB_URL yerel). PX ya da PC uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 * PCE testleri yetkileri geçici olarak geri verip yeniden kaldırır: güvenlik testleri sırayla koşar (--test-concurrency=1).
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { ofisSilSql } from '../support/ofis-temizle.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; PX/PC ek testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = !url || !anonKey || !serviceKey || !dbUrl;
if (process.env.CI && missing) throw new Error('CI: PX/PC ek testleri için Supabase anahtarları ve DB_URL gerekli (sessizce atlanmaz)');
let skip = missing ? 'Supabase anahtarları ya da DB_URL tanımlı değil' : false;

const root = new URL('../../', import.meta.url).pathname;
const PC = path.join(root, 'supabase/ops/privilege_cleanup');
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
/** psql betiği (yerel). Dönen: { status, out } — çağıran denetler */
const psql = (input) => {
  const r = spawnSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const sql = (q) => {
  const r = spawnSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  return r.stdout.trim();
};
/** Runbook dosyası; 01/04 salt okunur oturumda (prova ile aynı) */
const runFile = (f, readOnly = false) => {
  const r = spawnSync('psql', [dbUrl, '-X', '-q', '-A', '-v', 'ON_ERROR_STOP=1', '-f', path.join(PC, f)], {
    encoding: 'utf8',
    env: { ...process.env, PGOPTIONS: readOnly ? '-c default_transaction_read_only=on' : '' },
  });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const auditCount = () => sql('select count(*) from public.privilege_audit()');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Pe-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const PROBE = `zz_pce_probe_${RUN}`;
const users = [];
const orgs = [];
let n = 0;
let admin;

async function makeUser(label) {
  const email = `pxe-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

before(async () => {
  if (skip) return;
  const has = sql(`select (to_regprocedure('public.platform_extend_subscription(uuid,timestamp with time zone,text)') is not null)::text
                    || ',' || (to_regprocedure('public.privilege_audit()') is not null)::text`);
  if (has !== 'true,true') {
    if (process.env.CI) throw new Error(`CI: PX ya da PC bekleyen migration uygulanmamış (${has})`);
    skip = `PX / PC bu veritabanında uygulanmamış (${has})`;
    return;
  }
  admin = await makeUser('platform');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', admin.id)).error);
  await elevateToAal2(admin.client, `pxe-${RUN}`);
});

after(async () => {
  if (missing) return;
  // Temizlik hatası sessiz geçmez: biri başarısız olsa da kalanlar denenir, sonunda hepsi birlikte bildirilir
  const errors = [];
  const check = (what, error) => { if (error) errors.push(`${what}: ${error.message}`); };
  // Sapma sınaması yarıda kalırsa deneme tablosu kalmasın
  const drop = psql(`drop table if exists public.${PROBE};`);
  if (drop.status !== 0) errors.push(`deneme tablosu: ${drop.out}`);
  if (orgs.length) check('denetim kayıtları', (await service.from('audit_logs').delete().in('organization_id', orgs)).error);
  const temizlik = orgs.length ? psql(ofisSilSql(orgs)) : { status: 0 };
  if (temizlik.status !== 0) errors.push(`kurumlar: ${temizlik.out}`);
  for (const id of users) check(`kullanıcı ${id}`, (await service.auth.admin.deleteUser(id)).error);
  assert.deepEqual(errors, [], 'test verisi temizlenemedi');
});

describe('PX ek', () => {
  test('PXE-01 doğrudan veritabanı oturumu (SQL Editor / postgres) PX\'i çağıramaz', (t) => {
    if (skip) return t.skip(skip);
    const count = () => sql("select count(*) from public.subscription_payment_events where provider_event_id like 'manual-ext-%'");
    const before = count();
    const r = psql(`select public.platform_extend_subscription('00000000-0000-4000-8000-000000000000'::uuid, now() + interval '30 days', null);`);
    assert.notEqual(r.status, 0, `reddedilmeli:\n${r.out}`);
    assert.match(r.out, /forbidden/);
    assert.match(r.out, /iki adımlı doğrulanmış platform yöneticisine/, 'ret PX\'in kendi denetiminden gelir');
    assert.equal(count(), before, 'satır yazılmadı');
  });

  test('PXE-02 denetim kaydı uzatmayı yapan süper yöneticiye ve uzatılan aboneliğe yazılır', async (t) => {
    if (skip) return t.skip(skip);
    const org = await service.from('organizations').insert({ slug: `pxe-${RUN}-actor`, name: 'PXE denetim', reference_prefix: await freePrefix(service, 'E'), status: 'active' }).select('id').single();
    assert.ifError(org.error);
    orgs.push(org.data.id);
    assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: 'PXE denetim' })).error);
    const sub = await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', status: 'active', renewal_at: at(30) }).select('id').single();
    assert.ifError(sub.error);
    // UT (extension_type) kuruluysa eski fonksiyon oturuma kapalıdır; türlü fonksiyon onu içeriden çağırır
    const typed = sql("select to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,numeric,date,text,text)') is not null") === 't';
    const r = await admin.client.rpc(typed ? 'platform_extend_subscription_typed' : 'platform_extend_subscription', { p_org: org.data.id, p_period_end: at(60), ...(typed ? { p_type: 'free' } : {}) });
    assert.ifError(r.error);
    assert.equal(r.data.result, 'applied');
    const audit = await service.from('audit_logs').select('id, actor_id, target_type, target_id, metadata').eq('organization_id', org.data.id).eq('action', 'subscription.extended');
    assert.ifError(audit.error);
    assert.equal(audit.data.length, 1);
    assert.equal(await platformActor(service, audit.data[0].id, audit.data[0]), admin.id, 'denetimin sahibi uzatmayı yapan kişi');
    assert.equal(audit.data[0].target_type, 'subscription');
    assert.equal(audit.data[0].target_id, sub.data.id);
    assert.equal(audit.data[0].metadata.event_id, r.data.event_id);
    const ev = await service.from('subscription_payment_events').select('created_by').eq('provider_event_id', r.data.event_id).single();
    assert.ifError(ev.error);
    assert.equal(ev.data.created_by, admin.id);
  });
});

describe('PC ek', () => {
  test('PCE-01 sapma varken 05 KONTROL ile durur; yeniden verilen yetki kalmaz', (t) => {
    if (skip) return t.skip(skip);
    assert.equal(auditCount(), '0', 'ön koşul: PC uygulanmış, denetim boş');
    sql(`create table public.${PROBE} (id integer); revoke all on public.${PROBE} from anon, authenticated; grant truncate on public.${PROBE} to anon;`);
    try {
      const r = runFile('05_rollback.sql');
      assert.notEqual(r.status, 0, `05 sapmada başarılı olmamalı:\n${r.out}`);
      assert.match(r.out, /KONTROL: geri dönüş sonrası yetki durumu önceki envanterle aynı değil/);
      assert.equal(sql("select (to_regprocedure('public.privilege_audit()') is not null)::text"), 'true', 'denetim fonksiyonu yerinde');
      // Tek ihlal deneme tablosu: 05'in yeniden verdiği yetkilerden hiçbiri kalmadı (işlem bütünüyle geri alındı)
      assert.equal(sql("select string_agg(rol || '|' || nesne || '|' || yetki, ',' order by 1) from public.privilege_audit()"), `anon|${PROBE}|TRUNCATE`);
    } finally {
      sql(`drop table if exists public.${PROBE};`);
    }
    assert.equal(auditCount(), '0');
  });

  test('PCE-02 bütün bekleyenler uygulanmışken 05 → 01 → 03 → 04 döngüsü ("PC en son")', (t) => {
    if (skip) return t.skip(skip);
    assert.equal(auditCount(), '0');
    const rb = runFile('05_rollback.sql');
    let pre;
    try {
      assert.equal(rb.status, 0, `05 başarısız:\n${rb.out}`);
      assert.equal(sql("select (to_regprocedure('public.privilege_audit()') is null)::text"), 'true', '05 denetim fonksiyonunu kaldırır');
      pre = runFile('01_preflight.sql', true);
    } finally {
      // Her durumda yeniden uygulanır (sonraki testler PC uygulanmış şemayı bekler)
      const ap = runFile('03_apply.sql');
      assert.equal(ap.status, 0, `03 başarısız:\n${ap.out}`);
    }
    assert.equal(pre.status, 0, pre.out);
    assert.doesNotMatch(pre.out, /\bDUR\b/, `01 DUR verdi:\n${pre.out}`);
    const post = runFile('04_postflight.sql', true);
    assert.equal(post.status, 0, post.out);
    assert.doesNotMatch(post.out, /\b(DUR|HATA)\b/, `04:\n${post.out}`);
    assert.equal(auditCount(), '0', 'sonunda privilege_audit() boş');
  });
});
