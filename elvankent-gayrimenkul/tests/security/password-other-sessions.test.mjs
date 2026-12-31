/**
 * Şifre değişince kişinin öteki oturumları kapanır, değiştirdiği oturum açık kalır.
 * Yerel Supabase'e karşı çalışır; geçici kullanıcı (pwoturum-*@example.test) oluşturup siler.
 *
 *  PO-S1  Hesabım ekranındaki çağrı (auth.updateUser): öteki oturum yenilenemez ve tanınmaz; değiştiren oturum yenilenir
 *  PO-S2  Uygulama bu çağrıyı kişinin kendi oturumuyla yapar (sunucu anahtarıyla yapılsaydı kendi oturumu da kapanırdı)
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) throw new Error('Bu test yalnızca yerel Supabase ile çalışır');
const skip = !url || !anonKey || !serviceKey ? 'Supabase ortam değişkenleri tanımlı değil' : false;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = skip ? null : createClient(url, serviceKey, opts);
const users = [];
after(async () => {
  for (const id of users) await service.auth.admin.deleteUser(id);
});

test('PO-S1 şifre değişince öteki oturum kapanır, değiştiren oturum sürer', { skip }, async () => {
  const email = `pwoturum-${randomBytes(4).toString('hex')}@example.test`;
  const password = `Aa1!${randomBytes(9).toString('base64url')}`;
  const made = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(made.error);
  users.push(made.data.user.id);
  const signIn = async () => {
    const client = createClient(url, anonKey, opts);
    assert.ifError((await client.auth.signInWithPassword({ email, password })).error);
    return client;
  };
  const [changer, other] = [await signIn(), await signIn()];
  assert.ifError((await other.auth.getUser()).error);

  assert.ifError((await changer.auth.updateUser({ password: `${password}x` })).error);

  assert.ok((await other.auth.getUser()).error, 'öteki oturum tanınmamalı');
  assert.ok((await other.auth.refreshSession()).error, 'öteki oturum yenilenmemeli');
  assert.ifError((await changer.auth.getUser()).error);
  assert.ifError((await changer.auth.refreshSession()).error);
});

test('PO-S2 uygulama şifreyi kişinin kendi oturumuyla değiştirir', () => {
  const src = readFileSync(new URL('../../src/app/actions/auth.ts', import.meta.url), 'utf8');
  assert.match(src, /session\.supabase\.auth\.updateUser\(\{ password: parsed\.data \}\)/);
});
