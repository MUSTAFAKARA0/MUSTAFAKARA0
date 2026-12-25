/**
 * Veritabanı güvenlik testleri için geçici ofis kurulumu (yalnız yerel Supabase).
 * Ortam yoksa `skip` doludur; CI'da eksik ortam hatadır (sessizce atlanmaz).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { ofisSilSql } from './ofis-temizle.mjs';
import { freePrefix } from './org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) throw new Error('NEXT_PUBLIC_SUPABASE_URL yerel değil');
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
export const missing = !url || !anonKey || !serviceKey || !dbUrl;
if (process.env.CI && missing) throw new Error('CI: Supabase anahtarları ve DB_URL gerekli (sessizce atlanmaz)');

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export const newClient = (key = anonKey) => createClient(url, key, opts);
export const service = missing ? null : newClient(serviceKey);
export const anon = missing ? null : newClient();
export const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();

export const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};
export const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
/** Yetki reddi: tablo / sütun / fonksiyon yetkisi yok ya da RLS satır bırakmadı */
export const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0);

/** @param {string} tag kısa küçük harf ek (test dosyasına özgü) */
export function makeWorld(tag) {
  const run = randomBytes(3).toString('hex');
  const password = `Sw-${randomBytes(8).toString('hex')}-7a`;
  const orgs = [];
  const users = [];
  let n = 0;
  let prev;
  const world = {
    run,
    async start() {
      const cols = 'enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy, enforce_subscription_limits';
      prev = ok(await service.from('platform_settings').select(cols).eq('id', true).single());
      ok(await service.from('platform_settings').update({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false, enforce_subscription_limits: false }).eq('id', true));
    },
    async user(label) {
      const email = `${tag}-${run}-${label}-${++n}@example.test`;
      const id = ok(await service.auth.admin.createUser({ email, password, email_confirm: true })).user.id;
      users.push(id);
      const client = newClient();
      ok(await client.auth.signInWithPassword({ email, password }));
      return { id, email, client };
    },
    /** roles: { ad: rol } */
    async org(label, roles, sub = {}) {
      const id = ok(await service.from('organizations').insert({ slug: `${tag}test-${run}-${label}`, name: `Sınama ${label}`, reference_prefix: await freePrefix(service, 'S'), status: 'active' }).select('id').single()).id;
      orgs.push(id);
      ok(await service.from('organization_settings').insert({ organization_id: id, display_name: `Sınama ${label}` }));
      ok(await service.from('subscriptions').insert({ organization_id: id, plan_id: 'profesyonel', status: 'active', ...sub }));
      const u = {};
      for (const [name, role] of Object.entries(roles)) {
        u[name] = await world.user(`${label}-${name}`);
        ok(await service.from('organization_members').insert({ organization_id: id, user_id: u[name].id, role, status: 'active' }));
      }
      return { id, u };
    },
    async stop() {
      if (missing) return;
      if (prev) ok(await service.from('platform_settings').update(prev).eq('id', true));
      if (orgs.length) psql(ofisSilSql(orgs));
      for (const id of users) await service.auth.admin.deleteUser(id);
    },
  };
  return world;
}
