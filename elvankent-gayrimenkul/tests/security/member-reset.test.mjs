/**
 * Üye şifre / iki adımlı doğrulama sıfırlama — kimlik sunucusu davranışı (gerçek yerel GoTrue ile; sentetik hesaplar).
 * İşlemin kendisi src/modules/platform/member-reset.ts içindeki performMemberReset'tir; burada eylem dosyasındaki
 * bağımlılıkların aynısı (yönetim API'si) verilir.
 *
 *   MR-S01  şifre sıfırlama: hedefin BÜTÜN oturum kayıtları ve yenileme jetonları geçersizleşir; eski şifre çalışmaz
 *   MR-S02  BİLİNEN SINIR: eski erişim jetonu süresi dolana kadar veritabanı API'sinde doğrudan çalışır (tam iptal DEĞİL)
 *   MR-S03  doğrulama sıfırlama: faktörler silinir, şifre yenilenir, AAL2 oturum da dahil oturumlar kapanır
 *   MR-S04  NEDEN şifre de yenileniyor: yalnız faktör silmek oturumu kapatmaz (oturum AAL1 olarak yaşamaya devam eder)
 *   MR-S05  ele geçirme zinciri: sıfırlamadan sonra hedef hesaba geçici şifreyle girilip yeni doğrulayıcı KURULABİLİR; bu yüzden
 *           sıfırlama yetkisi kuralla sınırlanır (kural: tests/unit/member-reset.test.mjs, uçtan uca: tests/e2e/member-reset.spec.ts)
 *
 * Gerekli: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, DB_URL (hepsi yerel)
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { freshTotp } from './totp.mjs';
import { performMemberReset } from '../../src/modules/platform/member-reset.ts';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; üye sıfırlama testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = !url || !anonKey || !serviceKey || !dbUrl;
if (process.env.CI && missing) throw new Error('CI: üye sıfırlama testleri için Supabase anahtarları ve DB_URL gerekli (sessizce atlanmaz)');
const skip = missing ? 'Supabase anahtarları ya da DB_URL tanımlı değil' : false;

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const RUN = randomBytes(3).toString('hex');
const users = [];
let n = 0;
const newPassword = () => `Mr-${randomBytes(8).toString('hex')}-7a`;
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const count = (sql) => Number(psql(sql));

async function makeUser() {
  const email = `mr-${RUN}-${++n}@example.test`;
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
/** Hedefe doğrulanmış TOTP kurar ve oturumu AAL2'ye çıkarır */
async function enrollTotp(client) {
  const en = await client.auth.mfa.enroll({ factorType: 'totp' });
  assert.ifError(en.error);
  const { code } = await freshTotp(en.data.totp.secret, -1);
  const v = await client.auth.mfa.challengeAndVerify({ factorId: en.data.id, code });
  assert.ifError(v.error);
  return (await client.auth.getSession()).data.session;
}
const claims = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
const refresh = (refreshToken) =>
  fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: anonKey, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
const ownProfile = (accessToken, id) =>
  fetch(`${url}/rest/v1/profiles?select=id&id=eq.${id}`, { headers: { apikey: anonKey, authorization: `Bearer ${accessToken}` } });
const getUser = (accessToken) => createClient(url, anonKey, opts).auth.getUser(accessToken);

/** Eylem dosyasındaki bağımlılıkların aynısı (src/app/actions/admin-users.ts → resetMember) */
const deps = (generated) => ({
  listFactorIds: async (id) => {
    const { data, error } = await service.auth.admin.mfa.listFactors({ userId: id });
    return error ? { error: true } : { ids: data.factors.map((f) => f.id) };
  },
  deleteFactor: async (id, factorId) => ({ ok: !(await service.auth.admin.mfa.deleteFactor({ id: factorId, userId: id })).error }),
  requirePasswordChange: async (id) => ({ ok: !(await service.from('profiles').update({ password_change_required: true }).eq('id', id)).error }),
  setPassword: async (id, password) => ({ ok: !(await service.auth.admin.updateUserById(id, { password })).error }),
  generatePassword: () => generated,
});

after(async () => {
  for (const id of users) await service?.auth.admin.deleteUser(id);
});

describe('üye sıfırlama: kimlik sunucusu davranışı', { skip }, () => {
  test('MR-S01 şifre sıfırlama iki ayrı cihazdaki oturumu da kapatır; yenileme jetonları ve eski şifre geçersiz; ilk girişte değiştirme işaretli', async () => {
    const u = await makeUser();
    const a = await signIn(u.email, u.password);
    const b = await signIn(u.email, u.password);
    assert.ok(a.session && b.session);
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 2);
    const temp = newPassword();
    const out = await performMemberReset(deps(temp), { kind: 'password', userId: u.id });
    assert.deepEqual([out.ok, out.password, out.forceChange, out.sessions, out.mfa], [true, 'ok', 'ok', 'revoked', 'not_requested']);
    // Oturum kayıtları ve yenileme jetonları: sunucuda yok
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 0, 'oturum kaydı kalmadı');
    assert.equal(count(`select count(*) from auth.refresh_tokens where user_id = '${u.id}' and not revoked`), 0, 'geçerli yenileme jetonu kalmadı');
    for (const s of [a.session, b.session]) {
      assert.notEqual((await refresh(s.refresh_token)).status, 200, 'eski yenileme jetonu reddedilir');
      assert.ok((await getUser(s.access_token)).error, 'kimlik sunucusu eski oturumu tanımaz (panel bunu her istekte sorar)');
    }
    assert.ok((await signIn(u.email, u.password)).error, 'eski şifre çalışmaz');
    assert.ok((await signIn(u.email, temp)).session, 'geçici şifreyle girilir');
    assert.equal(psql(`select password_change_required from public.profiles where id = '${u.id}'`), 't');
  });

  test("MR-S02 BİLİNEN SINIR: sıfırlamadan sonra eski erişim jetonu, süresi dolana kadar veritabanı API'sinde doğrudan çalışır", async () => {
    const u = await makeUser();
    const { session } = await signIn(u.email, u.password);
    await performMemberReset(deps(newPassword()), { kind: 'password', userId: u.id });
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 0);
    // Oturum kaydı silindi; yine de jeton imzası ve süresi geçerli olduğu için PostgREST kabul eder. Bu, tam iptal DEĞİLDİR.
    const res = await ownProfile(session.access_token, u.id);
    assert.equal(res.status, 200, 'sınır: eski erişim jetonu doğrudan API çağrısında hâlâ kabul ediliyor');
    assert.deepEqual(await res.json(), [{ id: u.id }], 'kendi satırını okuyabiliyor (RLS jetondaki kimliğe göre çalışır)');
    const c = claims(session.access_token);
    const lifetime = c.exp - c.iat;
    assert.ok(c.exp * 1000 > Date.now(), 'jetonun süresi henüz dolmadı');
    // Açık kalan pencere en fazla jeton ömrü kadardır (proje ayarı; yerelde ölçülen değer günlüğe yazılır)
    assert.ok(lifetime > 0 && lifetime <= 24 * 3600, `jeton ömrü makul aralıkta: ${lifetime} sn`);
    console.log(`MR-S02 ölçüm: yerel erişim jetonu ömrü ${lifetime} sn; sıfırlamadan sonra kalan pencere en fazla bu kadar`);
  });

  test('MR-S03 doğrulama sıfırlama: faktörler silinir, şifre yenilenir; AAL2 oturum da kapanır; yeni giriş doğrulayıcısız (AAL1)', async () => {
    const u = await makeUser();
    const first = await signIn(u.email, u.password);
    const aal2 = await enrollTotp(first.client);
    assert.equal(claims(aal2.access_token).aal, 'aal2');
    const other = await signIn(u.email, u.password); // ikinci cihaz (kod girilmemiş)
    assert.equal(count(`select count(*) from auth.mfa_factors where user_id = '${u.id}' and status = 'verified'`), 1);
    const temp = newPassword();
    const out = await performMemberReset(deps(temp), { kind: 'mfa', userId: u.id });
    assert.deepEqual([out.ok, out.mfa, out.mfaFactorsFound, out.mfaFactorsDeleted, out.password, out.sessions], [true, 'ok', 1, 1, 'ok', 'revoked']);
    assert.equal(out.temporaryPassword, temp);
    assert.equal(count(`select count(*) from auth.mfa_factors where user_id = '${u.id}'`), 0);
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 0);
    assert.notEqual((await refresh(aal2.refresh_token)).status, 200, 'AAL2 oturumun yenileme jetonu reddedilir');
    assert.notEqual((await refresh(other.session.refresh_token)).status, 200, 'diğer cihazın yenileme jetonu reddedilir');
    assert.ok((await getUser(aal2.access_token)).error);
    const again = await signIn(u.email, temp);
    assert.ok(again.session, 'geçici şifreyle girilir');
    assert.equal(claims(again.session.access_token).aal, 'aal1');
    assert.equal((await again.client.auth.mfa.listFactors()).data.totp.length, 0);
    assert.equal(psql(`select password_change_required from public.profiles where id = '${u.id}'`), 't');
  });

  test('MR-S04 karşılaştırma: YALNIZ faktör silmek oturumu kapatmaz (bu yüzden doğrulama sıfırlama şifreyi de yeniler)', async () => {
    const u = await makeUser();
    const first = await signIn(u.email, u.password);
    const aal2 = await enrollTotp(first.client);
    const factors = await service.auth.admin.mfa.listFactors({ userId: u.id });
    for (const f of factors.data.factors) assert.ifError((await service.auth.admin.mfa.deleteFactor({ id: f.id, userId: u.id })).error);
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 1, 'oturum kaydı duruyor');
    assert.ifError((await getUser(aal2.access_token)).error);
    const r = await refresh(aal2.refresh_token);
    assert.equal(r.status, 200, 'yenileme jetonu hâlâ geçerli');
    assert.equal(claims((await r.json()).access_token).aal, 'aal1', "oturum yalnız AAL1'e düşer, kapanmaz");
  });

  test('MR-S05 ele geçirme zinciri teknik olarak mümkündür: sıfırlamayı yapan, geçici şifreyle girip KENDİ doğrulayıcısını kurabilir', async () => {
    // Bu test açığın neden gerçek olduğunu gösterir: sıfırlama yetkisi olan herkes hedefin hesabına tam erişir.
    // Engelleyen şey kimlik sunucusu değil, yetki kuralıdır (yönetici → yönetici / sahip reddi; birim + uçtan uca testler).
    const victim = await makeUser();
    const v = await signIn(victim.email, victim.password);
    await enrollTotp(v.client);
    const temp = newPassword();
    const out = await performMemberReset(deps(temp), { kind: 'mfa', userId: victim.id });
    assert.equal(out.ok, true);
    const attacker = await signIn(victim.email, temp);
    assert.ok(attacker.session, 'sıfırlamayı yapan, hedef olarak oturum açar');
    const takeover = await enrollTotp(attacker.client);
    assert.equal(claims(takeover.access_token).aal, 'aal2', 've hedef hesaba kendi doğrulayıcısını bağlayıp AAL2 olur');
    assert.equal(claims(takeover.access_token).sub, victim.id);
  });
});
