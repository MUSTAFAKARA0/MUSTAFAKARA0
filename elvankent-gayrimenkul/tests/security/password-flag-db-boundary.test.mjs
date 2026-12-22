/**
 * G-SEC-11 C-2 · Bayraklı oturumun (password_change_required) veri API'si sınırı — MEVCUT davranışın belgesi (düzeltme değil).
 *
 * Kapı uygulama katmanındadır (src/platform/auth/session.ts): panel sayfaları, sunucu eylemleri ve /api/admin uçları bayraklı
 * kullanıcıya ofis bağlamı vermez. Veritabanı (RLS) bayrağı bilmez: aynı oturum jetonuyla veri API'sine (PostgREST) doğrudan
 * gidilirse erişim, rolün RLS'de izin verdiği ölçüde KENDİ ofisinde açıktır. Bu bilinen sınırdır (C-2; DB düzeyinde kapı ayrı iş).
 * Bu dosya sınırın nerede bittiğini sınar: başka ofis yok, rol dışı yetki yok, kapı uygulamada var.
 *
 *   PFB-01  BİLİNEN SINIR: bayraklı danışman kendi ofisinde rolünün gördüğü müşteriyi veri API'sinden okuyabilir (RLS sınırı)
 *   PFB-02  kiracı izolasyonu: bayraklı danışman ve bayraklı ofis sahibi başka ofisin müşterisini okuyamaz, güncelleyemez,
 *           silemez, başka ofise müşteri ekleyemez
 *   PFB-03  rol sınırı: bayraklı danışman kendi üyeliğini yükseltemez, kendi ofisinde başkasına atanmış müşteriyi göremez
 *           (agent_scope = own), bayrağı ve platform yöneticiliğini kendisi değiştiremez
 *   PFB-04  uygulama katmanı kapısı (her ortamda koşar): getOrgContext bayrakta bağlam vermez, requireOrgContext reddeder,
 *           sayfa kapısı Hesabım'a yönlendirir; /api/admin uçlarının hepsi bu kapılardan birini kullanır
 *
 * Gerekli (PFB-01…03): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (hepsi yerel)
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { crmFixture } from '../support/crm-fixture.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fx = crmFixture('pfb');
const { service } = fx;
if (process.env.CI && fx.missing) throw new Error('CI: C-2 sınır testleri için Supabase anahtarları gerekli (sessizce atlanmaz)');
const skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

let a; // bayraklı kişilerin ofisi
let b; // başka ofis
let mine; // a.u.d'ye atanmış müşteri
let peer; // a.u.d2'ye atanmış müşteri
let other; // b'nin müşterisi
const ids = (r) => (r.data ?? []).map((x) => x.id);
const setFlag = async (id, value) => assert.ifError((await service.from('profiles').update({ password_change_required: value }).eq('id', id)).error);
const flag = async (id) => (await service.from('profiles').select('password_change_required, is_super_admin').eq('id', id).single()).data;

before(async () => {
  if (skip) return;
  a = await fx.makeOrg('a', { sahip: 'owner', d: 'agent', d2: 'agent' });
  b = await fx.makeOrg('b', { sahip: 'owner', d: 'agent' });
  mine = await fx.customerFor(a.id, a.u.d.id);
  peer = await fx.customerFor(a.id, a.u.d2.id);
  other = await fx.customerFor(b.id, b.u.d.id);
  // Bayrak, üye sıfırlamanın yaptığı gibi sunucu anahtarıyla açılır; oturum jetonu bayrağı taşımaz (RLS onu görmez)
  await setFlag(a.u.d.id, true);
  await setFlag(a.u.sahip.id, true);
});

after(async () => {
  if (fx.missing) return;
  await fx.cleanup();
});

describe('C-2 bayraklı oturumun veri API sınırı', { concurrency: false }, () => {
  test('PFB-01 BİLİNEN SINIR: bayraklı danışman kendi ofisinde rolünün gördüğü müşteriyi veri API\'sinden okur (kapı uygulamada)', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal((await flag(a.u.d.id)).password_change_required, true);
    const r = await a.u.d.client.from('customers').select('id').eq('id', mine.id);
    assert.ifError(r.error);
    // Belge: bu satır görünür. DB düzeyinde bayrak kapısı eklenirse bu test bilinçli olarak güncellenir (C-2 kapanır).
    assert.deepEqual(ids(r), [mine.id], 'bilinen sınır: RLS bayrağı bilmez');
  });

  test('PFB-02 kiracı izolasyonu: bayraklı danışman / sahip başka ofisin müşterisini okuyamaz, değiştiremez, silemez; oraya ekleyemez', async (t) => {
    if (skip) return t.skip(skip);
    for (const [who, client] of [['danışman', a.u.d.client], ['sahip', a.u.sahip.client]]) {
      const sel = await client.from('customers').select('id').eq('organization_id', b.id);
      assert.ifError(sel.error);
      assert.deepEqual(ids(sel), [], `${who}: başka ofisin müşterisi görünmez`);
      assert.deepEqual(ids(await client.from('customers').select('id').eq('id', other.id)), [], `${who}: kimlikle de görünmez`);
      assert.deepEqual(ids(await client.from('leads').select('id').eq('id', other.leadId)), [], `${who}: talebi de görünmez`);
      const upd = await client.from('customers').update({ full_name: 'pfb-sizinti' }).eq('id', other.id).select('id');
      assert.deepEqual(ids(upd), [], `${who}: güncelleme hiçbir satıra uygulanmaz`);
      const del = await client.from('customers').delete().eq('id', other.id).select('id');
      assert.deepEqual(ids(del), [], `${who}: silme hiçbir satıra uygulanmaz`);
      const ins = await client.from('customers').insert({ organization_id: b.id, full_name: 'pfb-sizinti', phone: '0555 300 99 99' }).select('id');
      assert.ok(ins.error, `${who}: başka ofise ekleme reddedilir`);
    }
    const still = await service.from('customers').select('id, full_name').eq('id', other.id).single();
    assert.ifError(still.error);
    assert.notEqual(still.data.full_name, 'pfb-sizinti', 'başka ofisin müşterisi değişmedi');
    assert.equal((await service.from('customers').select('id').eq('organization_id', b.id).eq('full_name', 'pfb-sizinti')).data.length, 0);
  });

  test('PFB-03 rol sınırı: bayraklı danışman üyeliğini yükseltemez, başkasına atanmış müşteriyi görmez, bayrağı kendisi kaldıramaz', async (t) => {
    if (skip) return t.skip(skip);
    const up = await a.u.d.client.from('organization_members').update({ role: 'owner' }).eq('organization_id', a.id).eq('user_id', a.u.d.id).select('user_id');
    assert.ok(up.error || (up.data ?? []).length === 0, 'kendi rolünü yükseltemez');
    const m = await service.from('organization_members').select('role').eq('organization_id', a.id).eq('user_id', a.u.d.id).single();
    assert.equal(m.data.role, 'agent');
    assert.deepEqual(ids(await a.u.d.client.from('customers').select('id').eq('id', peer.id)), [], 'agent_scope = own: başkasının müşterisi görünmez');
    for (const values of [{ password_change_required: false }, { is_super_admin: true }]) {
      const r = await a.u.d.client.from('profiles').update(values).eq('id', a.u.d.id).select('id');
      assert.ok(r.error, `${Object.keys(values)[0]} sütunu oturum kullanıcısına kapalı`);
    }
    assert.deepEqual(await flag(a.u.d.id), { password_change_required: true, is_super_admin: false });
  });
});

describe('C-2 uygulama katmanı kapısı (session.ts)', () => {
  const fn = (src, start) => {
    const i = src.indexOf(start);
    assert.ok(i >= 0, `bulunamadı: ${start}`);
    return src.slice(i, src.indexOf('\n}', i) + 2);
  };
  const session = read('src/platform/auth/session.ts');

  test('PFB-04 bayrakta bağlam yok, eylem reddedilir, sayfa Hesabım\'a gider; /api/admin uçlarının hepsi kapıdan geçer', () => {
    assert.match(session, /export const getOrgContext = cache\(async \(\): Promise<OrgContext \| null> => \{\n\s+const ctx = await loadOrgContext\(\);\n\s+return ctx && !ctx\.profile\.passwordChangeRequired \? ctx : null;\n\}\);/);
    assert.match(fn(session, 'export async function requireOrgContext('), /if \(ctx\.profile\.passwordChangeRequired\) throw new ForbiddenError\(PASSWORD_CHANGE_REQUIRED_MESSAGE\);/);
    assert.match(fn(session, 'export async function requirePageContext('), /if \(ctx\.profile\.passwordChangeRequired && !options\.allowPasswordChangePending\) redirect\(PASSWORD_CHANGE_PATH\);/);
    const routes = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name === 'route.ts') routes.push(full.slice(ROOT.length));
      }
    };
    walk(join(ROOT, 'src/app/api/admin'));
    assert.ok(routes.length >= 5, `beklenen /api/admin uçları bulundu: ${routes.length}`);
    for (const r of routes) {
      assert.match(read(r), /\b(getOrgContext|requireOrgContext|requirePermission|requireSuperAdmin)\(/, `${r}: kapı yok`);
    }
  });
});
