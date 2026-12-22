/**
 * G-SEC-11 C-1 · "Şifre değişikliği bekliyor" bayrağını yalnız sunucu temizler (supabase/pending/20270614000003_password_flag_server_only.sql).
 * Gerçek yerel GoTrue + PostgREST ile; sentetik hesaplar. Bayraklı oturum, üye sıfırlamadaki gibi kurtarma bağlantısıyla açılır.
 *
 *   PFS-01  bayraklı kullanıcı, şifresini değiştirmeden rpc/clear_password_change_required çağıramaz (42501); bayrak yerinde
 *   PFS-02  bayraklı kullanıcı sütunu doğrudan da güncelleyemez (profiles'ta yalnız full_name, phone yazılabilir)
 *   PFS-03  ziyaretçi (anon) de çağıramaz
 *   PFS-04  katalog: authenticated / anon / PUBLIC yürütemez, service_role yürütür; fonksiyon gövdesi ve öznitelikleri değişmedi
 *   PFS-05  doğru yol: şifre değişikliği kimlik sunucusunda başarılı olduktan SONRA sunucu (service_role) bayrağı temizler —
 *           updatePassword'ün kullandığı clearPasswordChangeFlag ile; kişi kendi şifresiyle girer
 *
 * Bekleyen migration uygulanmamış yerel veritabanında testler atlanır (neden yazılır); CI'da uygulanmamışsa KIRMIZI.
 * Gerekli: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, DB_URL (hepsi yerel)
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { performMemberReset } from '../../src/modules/platform/member-reset.ts';
import { clearPasswordChangeFlag } from '../../src/platform/auth/password-flag.ts';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; bu testler yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = !url || !anonKey || !serviceKey || !dbUrl;
if (process.env.CI && missing) throw new Error('CI: C-1 testleri için Supabase anahtarları ve DB_URL gerekli (sessizce atlanmaz)');
let skip = missing ? 'Supabase anahtarları ya da DB_URL tanımlı değil' : false;

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const RUN = randomBytes(3).toString('hex');
const users = [];
let n = 0;
const newPassword = () => `Pf-${randomBytes(8).toString('hex')}-7a`;
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const FN = "'public.clear_password_change_required()'";
const flag = (id) => psql(`select password_change_required from public.profiles where id = '${id}'`);

async function makeUser() {
  const email = `pfs-${RUN}-${++n}@example.test`;
  const password = newPassword();
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  return { id: data.user.id, email, password };
}
async function signIn(email, password) {
  const client = createClient(url, anonKey, opts);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  return { client, session: data?.session ?? null, error };
}
/** Eylem dosyasındaki bağımlılıkların aynısı (src/app/actions/admin-users.ts → resetMember); e-posta yerine jeton yakalanır */
const deps = (mail) => ({
  listFactorIds: async () => ({ ids: [] }),
  deleteFactor: async () => ({ ok: true }),
  requirePasswordChange: async (id) => ({ ok: !(await service.from('profiles').update({ password_change_required: true }).eq('id', id)).error }),
  setPassword: async (id, password) => ({ ok: !(await service.auth.admin.updateUserById(id, { password })).error }),
  generatePassword: newPassword,
  sendRecoveryLink: async (id) => {
    const { data: u } = await service.auth.admin.getUserById(id);
    const { data, error } = await service.auth.admin.generateLink({ type: 'recovery', email: u.user.email });
    if (error || !data?.properties?.hashed_token) return { ok: false };
    mail.tokenHash = data.properties.hashed_token;
    return { ok: true };
  },
});
/** Sıfırlanmış hedef + e-postadaki bağlantıyla açılmış bayraklı oturum (/admin/auth/callback ile aynı doğrulama) */
async function flaggedSession() {
  const u = await makeUser();
  const mail = {};
  const out = await performMemberReset(deps(mail), { kind: 'password', userId: u.id });
  assert.equal(out.ok, true);
  const client = createClient(url, anonKey, opts);
  const { data, error } = await client.auth.verifyOtp({ token_hash: mail.tokenHash, type: 'recovery' });
  assert.ifError(error);
  assert.ok(data.session);
  assert.equal(flag(u.id), 't', 'oturum bayraklı');
  return { ...u, client, accessToken: data.session.access_token };
}

before(() => {
  if (skip) return;
  // Kural kurulu mu: oturum kullanıcısı fonksiyonu yürütebiliyorsa bekleyen dosya uygulanmamıştır
  if (psql(`select has_function_privilege('authenticated', ${FN}, 'execute')`) === 't') {
    if (process.env.CI) throw new Error('CI: 20270614000003_password_flag_server_only.sql uygulanmamış: oturum kullanıcısı bayrağı kendisi kaldırabiliyor (C-1)');
    skip = 'C-1 bekleyen migration (20270614000003) bu veritabanında uygulanmamış (supabase/pending)';
  }
});

after(async () => {
  for (const id of users) await service?.auth.admin.deleteUser(id);
});

describe('C-1 bayrağı yalnız sunucu temizler', { concurrency: false }, () => {
  test('PFS-01 bayraklı kullanıcı şifresini değiştirmeden rpc/clear_password_change_required çağıramaz (42501); bayrak yerinde', async (t) => {
    if (skip) return t.skip(skip);
    const u = await flaggedSession();
    const rpc = await u.client.rpc('clear_password_change_required');
    assert.ok(rpc.error, 'RPC reddedilmeli');
    assert.equal(rpc.error.code, '42501', `beklenen permission denied, gelen: ${rpc.error.code} ${rpc.error.message}`);
    assert.equal(flag(u.id), 't', 'bayrak kalktı (C-1 açık)');
    // Ham PostgREST isteğiyle de aynı (istemci kitaplığından bağımsız)
    const res = await fetch(`${url}/rest/v1/rpc/clear_password_change_required`, {
      method: 'POST',
      headers: { apikey: anonKey, authorization: `Bearer ${u.accessToken}`, 'content-type': 'application/json' },
      body: '{}',
    });
    assert.ok(res.status === 401 || res.status === 403, `ham istek reddedilmeli, gelen ${res.status}`);
    assert.equal(flag(u.id), 't');
  });

  test('PFS-02 bayraklı kullanıcı sütunu doğrudan güncelleyemez (yalnız full_name, phone yazılabilir)', async (t) => {
    if (skip) return t.skip(skip);
    const u = await flaggedSession();
    for (const values of [{ password_change_required: false }, { is_super_admin: true }]) {
      const r = await u.client.from('profiles').update(values).eq('id', u.id).select('id');
      assert.ok(r.error, `${Object.keys(values)[0]}: güncelleme reddedilmeli`);
      assert.equal(r.error.code, '42501', `${Object.keys(values)[0]}: ${r.error.code} ${r.error.message}`);
    }
    assert.equal(flag(u.id), 't');
    assert.equal(psql(`select is_super_admin from public.profiles where id = '${u.id}'`), 'f');
  });

  test('PFS-03 ziyaretçi (anon) de çağıramaz', async (t) => {
    if (skip) return t.skip(skip);
    const r = await createClient(url, anonKey, opts).rpc('clear_password_change_required');
    assert.ok(r.error);
    assert.equal(r.error.code, '42501');
  });

  test('PFS-04 katalog: authenticated / anon / PUBLIC yürütemez, service_role yürütür; gövde ve öznitelikler değişmedi', (t) => {
    if (skip) return t.skip(skip);
    assert.equal(psql(`select has_function_privilege('authenticated', ${FN}, 'execute')::text || '/' || has_function_privilege('anon', ${FN}, 'execute')::text
      || '/' || has_function_privilege('service_role', ${FN}, 'execute')::text`), 'false/false/true');
    assert.equal(psql(`select count(*) from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
      where p.oid = to_regprocedure(${FN}) and x.grantee = 0`), '0', 'PUBLIC yetkisi yok');
    assert.equal(psql(`select count(*) from information_schema.role_routine_grants where routine_schema = 'public'
      and routine_name = 'clear_password_change_required' and grantee in ('authenticated', 'anon', 'PUBLIC')`), '0');
    // password_flag runbook'u (01/03/04) aynı gövde özetini bekler
    assert.equal(psql(`select prosecdef::text || '/' || array_to_string(proconfig, ',') || '/' || md5(btrim(regexp_replace(prosrc, '\\s+', ' ', 'g')))
      from pg_proc where oid = to_regprocedure(${FN})`), 'true/search_path=""/b3fbb383f5ec90062877ddb05907b54e');
  });

  test('PFS-05 doğru yol: şifre değişikliği başarılı olduktan SONRA sunucu (service_role) bayrağı temizler; kişi kendi şifresiyle girer', async (t) => {
    if (skip) return t.skip(skip);
    const u = await flaggedSession();
    const own = newPassword();
    // updatePassword ile aynı sıra: önce kimlik sunucusunda şifre değişir, ancak başarılıysa bayrak sunucuda temizlenir
    assert.ifError((await u.client.auth.updateUser({ password: own })).error);
    const logs = [];
    const cleared = await clearPasswordChangeFlag(
      () => service.from('profiles').update({ password_change_required: false }).eq('id', u.id),
      (...a) => logs.push(a),
    );
    assert.equal(cleared, true);
    assert.deepEqual(logs, []);
    assert.equal(flag(u.id), 'f');
    assert.ok((await signIn(u.email, own)).session, 'kişi kendi şifresiyle girer');
  });
});
