/**
 * Üye şifre / iki adımlı doğrulama sıfırlama — kimlik sunucusu davranışı (gerçek yerel GoTrue ile; sentetik hesaplar).
 * İşlemin kendisi src/modules/platform/member-reset.ts içindeki performMemberReset'tir; burada eylem dosyasındaki
 * bağımlılıkların aynısı (yönetim API'si) verilir.
 *
 *   MR-S01  şifre sıfırlama: hedefin BÜTÜN oturum kayıtları ve yenileme jetonları geçersizleşir; eski şifre çalışmaz
 *   MR-S02  BİLİNEN SINIR: eski erişim jetonu süresi dolana kadar veritabanı API'sinde doğrudan çalışır (tam iptal DEĞİL)
 *   MR-S03  doğrulama sıfırlama: faktörler silinir, şifre yenilenir, AAL2 oturum da dahil oturumlar kapanır
 *   MR-S04  NEDEN şifre de yenileniyor: yalnız faktör silmek oturumu kapatmaz (oturum AAL1 olarak yaşamaya devam eder)
 *   MR-S05  G-SEC-11: sıfırlama sonucu hiçbir şifre taşımaz; atanan rastgele şifre dışarı çıkmaz. Hesaba yalnız e-postadaki
 *           kurtarma bağlantısıyla (hedefin kendisi) girilir; bağlantıyla açılan oturum şifre değişikliği işaretlidir ve kişi
 *           kendi şifresini belirleyince normal girer. Eskiden geçici şifre sıfırlamayı yapana dönüyordu (ele geçirme zinciri).
 *   MR-S06  bağlantı şifre DEĞİŞTİKTEN SONRA üretilir: önceden üretilmiş kurtarma bağlantısı sıfırlamadan sonra çalışmaz
 *   (C-1 bayrağı oturum kullanıcısı kaldıramaz: tests/security/password-flag-server-only.test.mjs, PFS-01…05)
 *
 * Kurtarma bağlantısı: eylem dosyasındaki gibi generateLink({ type: 'recovery' }) ile üretilir; e-posta yerine özet jeton
 * burada yakalanır (gerçek e-posta gönderilmez) ve /admin/auth/callback'in yaptığı gibi verifyOtp ile doğrulanır.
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

/** Eylem dosyasındaki bağımlılıkların aynısı (src/app/actions/admin-users.ts → resetMember); e-posta yerine jeton yakalanır */
const deps = (generated, mail = {}) => ({
  listFactorIds: async (id) => {
    const { data, error } = await service.auth.admin.mfa.listFactors({ userId: id });
    return error ? { error: true } : { ids: data.factors.map((f) => f.id) };
  },
  deleteFactor: async (id, factorId) => ({ ok: !(await service.auth.admin.mfa.deleteFactor({ id: factorId, userId: id })).error }),
  requirePasswordChange: async (id) => ({ ok: !(await service.from('profiles').update({ password_change_required: true }).eq('id', id)).error }),
  setPassword: async (id, password) => ({ ok: !(await service.auth.admin.updateUserById(id, { password })).error }),
  generatePassword: () => generated,
  sendRecoveryLink: async (id) => {
    const { data: u } = await service.auth.admin.getUserById(id);
    const { data, error } = await service.auth.admin.generateLink({ type: 'recovery', email: u.user.email });
    if (error || !data?.properties?.hashed_token) return { ok: false };
    mail.tokenHash = data.properties.hashed_token;
    return { ok: true };
  },
});
/** /admin/auth/callback ile aynı doğrulama: özet jetonla kurtarma oturumu */
async function openRecoveryLink(tokenHash) {
  const client = createClient(url, anonKey, opts);
  const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
  return { client, session: data?.session ?? null, error };
}
const leaks = (out, secret) => JSON.stringify(out).includes(secret);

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
    const mail = {};
    const out = await performMemberReset(deps(temp, mail), { kind: 'password', userId: u.id });
    assert.deepEqual([out.ok, out.password, out.forceChange, out.sessions, out.mfa, out.recoveryEmail], [true, 'ok', 'ok', 'revoked', 'not_requested', 'ok']);
    assert.equal('temporaryPassword' in out, false, 'sonuçta şifre alanı yok');
    assert.equal(leaks(out, temp), false, 'atanan şifre sonuçta yok');
    // Oturum kayıtları ve yenileme jetonları: sunucuda yok
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 0, 'oturum kaydı kalmadı');
    assert.equal(count(`select count(*) from auth.refresh_tokens where user_id = '${u.id}' and not revoked`), 0, 'geçerli yenileme jetonu kalmadı');
    for (const s of [a.session, b.session]) {
      assert.notEqual((await refresh(s.refresh_token)).status, 200, 'eski yenileme jetonu reddedilir');
      assert.ok((await getUser(s.access_token)).error, 'kimlik sunucusu eski oturumu tanımaz (panel bunu her istekte sorar)');
    }
    assert.ok((await signIn(u.email, u.password)).error, 'eski şifre çalışmaz');
    assert.equal(psql(`select password_change_required from public.profiles where id = '${u.id}'`), 't');
    // Kişi e-postadaki bağlantıyla girer (yalnız o kişi alır)
    const link = await openRecoveryLink(mail.tokenHash);
    assert.ifError(link.error);
    assert.equal(claims(link.session.access_token).sub, u.id);
    assert.ok((await openRecoveryLink(mail.tokenHash)).error, 'bağlantı tek kullanımlık');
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
    const mail = {};
    const out = await performMemberReset(deps(temp, mail), { kind: 'mfa', userId: u.id });
    assert.deepEqual([out.ok, out.mfa, out.mfaFactorsFound, out.mfaFactorsDeleted, out.password, out.sessions, out.recoveryEmail], [true, 'ok', 1, 1, 'ok', 'revoked', 'ok']);
    assert.equal(leaks(out, temp), false);
    assert.equal(count(`select count(*) from auth.mfa_factors where user_id = '${u.id}'`), 0);
    assert.equal(count(`select count(*) from auth.sessions where user_id = '${u.id}'`), 0);
    assert.notEqual((await refresh(aal2.refresh_token)).status, 200, 'AAL2 oturumun yenileme jetonu reddedilir');
    assert.notEqual((await refresh(other.session.refresh_token)).status, 200, 'diğer cihazın yenileme jetonu reddedilir');
    assert.ok((await getUser(aal2.access_token)).error);
    const again = await openRecoveryLink(mail.tokenHash);
    assert.ok(again.session, 'kişi e-postadaki bağlantıyla girer');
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

  test('MR-S05 G-SEC-11: sıfırlamayı yapan şifreyi öğrenmez; hesaba yalnız bağlantıyla girilir, kişi kendi şifresini belirler', async () => {
    // Eskiden sonuç geçici şifreyi taşıyordu: sıfırlamayı yapan hedef olarak girip KENDİ doğrulayıcısını kurabiliyordu.
    const victim = await makeUser();
    const v = await signIn(victim.email, victim.password);
    await enrollTotp(v.client);
    const generated = newPassword();
    const mail = {};
    const out = await performMemberReset(deps(generated, mail), { kind: 'mfa', userId: victim.id });
    assert.equal(out.ok, true);
    assert.equal('temporaryPassword' in out, false);
    assert.equal(leaks(out, generated), false, 'sonuçta (yöneticiye dönen değerin kaynağı) şifre yok');
    assert.ok((await signIn(victim.email, victim.password)).error, 'eski şifre çalışmaz');
    // Bağlantıyı açan kişi şifresini belirler ve artık kendi şifresiyle girer; bayrak kendi oturumuyla temizlenir
    const link = await openRecoveryLink(mail.tokenHash);
    assert.ifError(link.error);
    const own = newPassword();
    assert.ifError((await link.client.auth.updateUser({ password: own })).error);
    // C-1: bayrağı oturum kullanıcısı değil, şifre değişikliğinden sonra sunucu temizler (updatePassword ile aynı yol)
    assert.ifError((await service.from('profiles').update({ password_change_required: false }).eq('id', victim.id)).error);
    assert.equal(psql(`select password_change_required from public.profiles where id = '${victim.id}'`), 'f');
    assert.ok((await signIn(victim.email, own)).session, 'kişi kendi şifresiyle girer');
    assert.ok((await signIn(victim.email, generated)).error, 'atanan rastgele şifre artık geçersiz');
  });

  test('MR-S06 bağlantı şifre değiştikten sonra üretilir: sıfırlamadan önce üretilmiş kurtarma bağlantısı çalışmaz', async () => {
    const u = await makeUser();
    const early = await service.auth.admin.generateLink({ type: 'recovery', email: u.email });
    assert.ifError(early.error);
    const mail = {};
    const out = await performMemberReset(deps(newPassword(), mail), { kind: 'password', userId: u.id });
    assert.equal(out.ok, true);
    assert.notEqual(mail.tokenHash, early.data.properties.hashed_token);
    assert.ok((await openRecoveryLink(early.data.properties.hashed_token)).error, 'önceki bağlantı geçersiz');
    assert.ifError((await openRecoveryLink(mail.tokenHash)).error);
  });
});
