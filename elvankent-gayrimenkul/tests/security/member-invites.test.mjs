// G-4 — Ekip daveti: üyelik yalnız davetlinin kabulüyle oluşur (supabase/pending/20270405000001_member_invites.sql)
// Üye ekleme her e-posta için aynı yanıtı verir (hesabı olan / olmayan / başka ofise bağlı ayırt edilemez), hesap açmaz ve
// üyelik yazmaz. Kurallar veritabanındadır; denemeler sunucu eylemi olmadan, doğrudan fonksiyonlarla ve veri API'siyle yapılır.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('mi');
const { service } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (hesap tablosu psql ile okunur)');
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const run = randomBytes(3).toString('hex');
let seq = 0;
const mail = (label) => `mi-${run}-${label}-${++seq}@example.test`;
const TABLE = 'organization_member_invites';
let o; // ana ofis (kurumsal: koltuk sınırı yok)
let p; // ikinci ofis (kurumsal): saatlik davet sınırı testler arasında birikmesin
let x; // başka ofis
let small; // başlangıç planı: 3 koltuk
let big; // kurumsal: koltuk sınırı yok
let tiny; // başlangıç planı, yalnız sahip: eşzamanlı davet
let down; // kurumsal → başlangıç: plan düşürme
let lim; // kurumsal: alıcı başına gönderim sınırları
let lim2; // kurumsal: IP başına gönderim sınırı
let orphan; // hiçbir ofise bağlı olmayan, etkin hesap
const extraUsers = [];

const token = () => {
  const t = randomBytes(32).toString('base64url');
  return { t, h: createHash('sha256').update(t).digest('hex') };
};
const errOf = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const failed = (r, code) => Boolean(r.error) && new RegExp(code).test(errOf(r));
const create = (actor, org, email, role = 'agent', tk = token(), name = 'Davetli Kişi', ip = null) =>
  service
    .rpc('org_member_invite_create', { p_actor: actor.id, p_org: org.id, p_email: email, p_full_name: name, p_role: role, p_token_hash: tk.h, p_ip_hash: ip })
    .then((r) => ({ ...r, tk }));
const revoke = async (actor, org, id) =>
  assert.ifError((await service.rpc('org_member_invite_revoke', { p_actor: actor.id, p_org: org.id, p_invite: id })).error);
const setMember = (org, userId, patch) =>
  service.from('organization_members').update(patch).eq('organization_id', org.id).eq('user_id', userId).select('user_id');
const ok = async (p) => {
  const r = await p;
  assert.ifError(r.error);
  assert.equal(r.data.length, 1);
  return { id: r.data[0].invite_id, email: r.data[0].invite_email, tk: r.tk };
};
const lookup = async (h, ip = null) => (await service.rpc('member_invite_lookup', { p_token_hash: h, p_ip_hash: ip })).data?.[0];
const accept = async (h, userId, ip = null, aal2 = false) => {
  const r = await service.rpc('member_invite_accept', { p_token_hash: h, p_user: userId, p_ip_hash: ip, p_aal2: aal2 });
  assert.ifError(r.error);
  return r.data[0];
};
const invite = async (id) => (await service.from(TABLE).select('*').eq('id', id).maybeSingle()).data;
const member = async (org, userId) =>
  (await service.from('organization_members').select('role, status, created_by').eq('organization_id', org.id).eq('user_id', userId).maybeSingle()).data;
const accountCount = (email) => Number(psql(`select count(*) from auth.users where lower(email) = lower('${email.replaceAll("'", "''")}')`));
async function account(email) {
  const { data, error } = await service.auth.admin.createUser({ email, password: `Mi-${randomBytes(8).toString('hex')}-7a`, email_confirm: true });
  assert.ifError(error);
  extraUsers.push(data.user.id);
  return data.user;
}
const audits = async (org, action) =>
  (await service.from('audit_logs').select('action, target_id, target_label, metadata, actor_id').eq('organization_id', org.id).eq('action', action)).data ??
  [];

before(async () => {
  if (skip) return;
  const probe = await service.rpc('member_invite_lookup', { p_token_hash: '0'.repeat(64), p_ip_hash: null });
  if (probe.error) {
    if (process.env.CI) throw new Error(`CI: ekip daveti migration'ı (MI) uygulanmamış: ${probe.error.message}`);
    skip = "Ekip daveti migration'ı (MI) bu veritabanında uygulanmamış (supabase/pending)";
    return;
  }
  o = await fx.makeOrg('ana', { sahip: 'owner', y1: 'admin', y2: 'admin', d: 'agent' }, 'own', 'kurumsal');
  p = await fx.makeOrg('ikinci', { sahip: 'owner', y1: 'admin', y2: 'admin', d: 'agent' }, 'own', 'kurumsal');
  x = await fx.makeOrg('diger', { sahip: 'owner', d: 'agent' });
  small = await fx.makeOrg('kucuk', { sahip: 'owner', d: 'agent' }, 'own', 'baslangic');
  big = await fx.makeOrg('buyuk', { sahip: 'owner' }, 'own', 'kurumsal');
  tiny = await fx.makeOrg('tek', { sahip: 'owner' }, 'own', 'baslangic');
  down = await fx.makeOrg('dusen', { sahip: 'owner', a: 'agent', b: 'agent', c: 'agent' }, 'own', 'kurumsal');
  lim = await fx.makeOrg('sinir', { sahip: 'owner' }, 'own', 'kurumsal');
  lim2 = await fx.makeOrg('sinir-ip', { sahip: 'owner' }, 'own', 'kurumsal');
  orphan = await fx.makeUser('bos');
});

after(async () => {
  if (fx.missing) return;
  for (const id of extraUsers) await service.auth.admin.deleteUser(id);
  await fx.cleanup();
});

describe('G-4 ekip daveti', { concurrency: false }, () => {
  test('MI-01 üye ekleme her e-posta için aynı yanıtı verir; hesap açmaz, üyelik yazmaz', async (t) => {
    if (skip) return t.skip(skip);
    const cases = {
      yok: mail('yok'),
      bos: (await service.auth.admin.getUserById(orphan.id)).data.user.email,
      baskaOfis: (await service.auth.admin.getUserById(x.u.d.id)).data.user.email,
    };
    const before = Object.fromEntries(Object.entries(cases).map(([k, e]) => [k, accountCount(e)]));
    assert.deepEqual(before, { yok: 0, bos: 1, baskaOfis: 1 });
    const shapes = [];
    for (const [k, email] of Object.entries(cases)) {
      const r = await create(o.u.sahip, o, email);
      assert.ifError(r.error);
      assert.equal(r.data.length, 1, k);
      const row = r.data[0];
      assert.equal(row.invite_email, email, k);
      // Süre her durumda aynı kuraldan (72 saat)
      const hours = (Date.parse(row.invite_expires_at) - Date.now()) / 3_600_000;
      assert.ok(hours > 71.9 && hours <= 72.01, `${k}: ${hours}`);
      shapes.push(Object.keys(row).sort().join(','));
      const stored = await invite(row.invite_id);
      assert.equal(stored.status, 'pending');
      assert.equal(stored.token_hash, r.tk.h);
      assert.equal(stored.accepted_user_id, null);
    }
    assert.equal(new Set(shapes).size, 1, 'yanıt biçimi e-postaya göre değişmemeli');
    // Hesap tablosu değişmedi, üyelik oluşmadı
    assert.deepEqual(Object.fromEntries(Object.entries(cases).map(([k, e]) => [k, accountCount(e)])), before);
    assert.equal(await member(o, orphan.id), null);
    assert.equal(await member(o, x.u.d.id), null);
    // Ekip listesi fonksiyonu davetlileri üye olarak göstermez
    const list = await o.u.sahip.client.rpc('list_org_members', { p_org: o.id });
    assert.ifError(list.error);
    for (const email of Object.values(cases)) assert.ok(!list.data.some((m) => m.email === email));
  });

  test('MI-02 davet satırını yalnız users.manage yetkilisi okur; token özeti hiçbir istemciye açılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const cols = 'id, organization_id, email, full_name, role, status, expires_at, last_sent_at, invited_by, created_at';
    for (const who of ['sahip', 'y1']) {
      const r = await o.u[who].client.from(TABLE).select(cols).eq('organization_id', o.id);
      assert.ifError(r.error);
      assert.ok(r.data.length >= 3, who);
    }
    // Danışman, başka ofisin sahibi, ofissiz hesap: satır yok
    for (const c of [o.u.d.client, x.u.sahip.client, orphan.client]) {
      const r = await c.from(TABLE).select('id').eq('organization_id', o.id);
      assert.ok(r.error || r.data.length === 0);
    }
    for (const col of ['token_hash', 'accepted_user_id', '*']) {
      const r = await o.u.sahip.client.from(TABLE).select(col).eq('organization_id', o.id);
      assert.ok(failed(r, 'permission denied|42501'), `${col}: ${errOf(r) || 'OKUNDU'}`);
    }
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const a = await anon.from(TABLE).select('id');
    assert.ok(a.error || a.data.length === 0);
  });

  test('MI-03 istemci davet tablosuna yazamaz ve davet fonksiyonlarını çağıramaz', async (t) => {
    if (skip) return t.skip(skip);
    const tk = token();
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const row = {
      organization_id: o.id,
      email: mail('yaz'),
      full_name: 'Yazma Denemesi',
      role: 'agent',
      token_hash: tk.h,
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const target = (await service.from(TABLE).select('id').eq('organization_id', o.id).limit(1)).data[0].id;
    for (const c of [o.u.sahip.client, o.u.y1.client, anon]) {
      assert.ok((await c.from(TABLE).insert(row)).error);
      const up = await c.from(TABLE).update({ status: 'accepted' }).eq('id', target).select('id');
      assert.ok(up.error || up.data.length === 0);
      const del = await c.from(TABLE).delete().eq('id', target).select('id');
      assert.ok(del.error || del.data.length === 0);
      const calls = [
        c.rpc('org_member_invite_create', {
          p_actor: o.u.sahip.id,
          p_org: o.id,
          p_email: mail('rpc'),
          p_full_name: 'Rpc Denemesi',
          p_role: 'agent',
          p_token_hash: tk.h,
        }),
        c.rpc('org_member_invite_resend', { p_actor: o.u.sahip.id, p_org: o.id, p_invite: target, p_token_hash: tk.h }),
        c.rpc('org_member_invite_revoke', { p_actor: o.u.sahip.id, p_org: o.id, p_invite: target }),
        c.rpc('org_member_invite_mark_sent', { p_invite: target }),
        c.rpc('member_invite_lookup', { p_token_hash: tk.h }),
        c.rpc('member_invite_accept', { p_token_hash: tk.h, p_user: orphan.id }),
        c.rpc('member_invite_decline', { p_token_hash: tk.h }),
      ];
      for (const r of await Promise.all(calls)) assert.ok(failed(r, 'permission denied|42501|PGRST202'), errOf(r) || 'ÇAĞRILDI');
    }
    assert.equal((await invite(target)).status, 'pending');
  });

  test('MI-04 kabul ekranı: hesabı olmayan şifre belirler, hesabı olan kendi şifresiyle onaylar; geçersiz token tek yanıt', async (t) => {
    if (skip) return t.skip(skip);
    const fresh = await ok(create(o.u.sahip, o, mail('yeni'), 'editor'));
    const existingEmail = (await account(mail('var'))).email;
    const existing = await ok(create(o.u.sahip, o, existingEmail));
    const a = await lookup(fresh.tk.h);
    assert.deepEqual([a.result, a.invite_email, a.invite_role, a.mode], ['ok', fresh.email, 'editor', 'create']);
    assert.ok(a.organization_name);
    const b = await lookup(existing.tk.h);
    assert.deepEqual([b.result, b.mode], ['ok', 'signin']);
    for (const h of [token().h, 'x', fresh.tk.t]) {
      const r = await lookup(h);
      assert.deepEqual([r.result, r.invite_email, r.organization_name, r.mode], ['invalid', null, null, null]);
    }
  });

  test('MI-05 kabul: üyelik davetteki rolle oluşur, davet tek kullanımlıktır, denetim kaydında token yoktur', async (t) => {
    if (skip) return t.skip(skip);
    const email = mail('kabul');
    const inv = await ok(create(o.u.y1, o, email, 'editor'));
    assert.equal(accountCount(email), 0);
    const user = await account(email);
    assert.equal(await member(o, user.id), null);
    const r = await accept(inv.tk.h, user.id, `ip-${run}-ok`);
    assert.deepEqual([r.result, r.organization_id, r.invite_email, r.invite_role], ['ok', o.id, email, 'editor']);
    assert.deepEqual(await member(o, user.id), { role: 'editor', status: 'active', created_by: o.u.y1.id });
    const stored = await invite(inv.id);
    assert.deepEqual([stored.status, stored.accepted_user_id], ['accepted', user.id]);
    // Tek kullanım: aynı bağlantı ikinci kez çalışmaz
    assert.equal((await accept(inv.tk.h, user.id)).result, 'invalid');
    assert.equal((await lookup(inv.tk.h)).result, 'invalid');
    const sent = (await audits(o, 'member_invite.sent')).filter((a) => a.target_id === inv.id);
    const accepted = (await audits(o, 'member_invite.accepted')).filter((a) => a.target_id === inv.id);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].actor_id, o.u.y1.id);
    assert.equal(accepted.length, 1);
    assert.equal(accepted[0].actor_id, user.id);
    const dump = JSON.stringify([...sent, ...accepted]);
    assert.ok(!dump.includes(inv.tk.t) && !dump.includes(inv.tk.h), 'denetim kaydında token / özet olmamalı');
  });

  test('MI-05b eşzamanlı kabul: aynı bağlantıyla beş istekten yalnız biri üyelik oluşturur; kabul ile yeniden gönderim kilitlenmez', async (t) => {
    if (skip) return t.skip(skip);
    const email = mail('yaris-kabul');
    const inv = await ok(create(o.u.sahip, o, email));
    const user = await account(email);
    assert.equal((await lookup(inv.tk.h)).acceptable, true);
    const results = await Promise.all(Array.from({ length: 5 }, () => accept(inv.tk.h, user.id)));
    assert.deepEqual(results.map((r) => r.result).sort(), ['invalid', 'invalid', 'invalid', 'invalid', 'ok']);
    assert.equal((await service.from('organization_members').select('user_id').eq('organization_id', o.id).eq('user_id', user.id)).data.length, 1);
    // Kabul ↔ yeniden gönderim: ikisi de hatasız döner (biri kazanır), kilitlenme (40P01) olmaz
    const e2 = mail('yaris-gonder');
    const inv2 = await ok(create(o.u.sahip, o, e2));
    const u2 = await account(e2);
    const [a, r] = await Promise.all([
      service.rpc('member_invite_accept', { p_token_hash: inv2.tk.h, p_user: u2.id, p_ip_hash: null }),
      service.rpc('org_member_invite_resend', { p_actor: o.u.sahip.id, p_org: o.id, p_invite: inv2.id, p_token_hash: token().h }),
    ]);
    assert.ifError(a.error);
    assert.ok(!r.error || failed(r, 'not_found'), errOf(r));
    const final = await invite(inv2.id);
    const joined = Boolean(await member(o, u2.id));
    assert.equal(final.status, joined ? 'accepted' : 'pending');
    assert.equal(a.data[0].result, joined ? 'ok' : 'invalid');
  });

  test('MI-06 yetkisiz kabul: davetin e-postasına ait olmayan hesap daveti kullanamaz', async (t) => {
    if (skip) return t.skip(skip);
    const inv = await ok(create(o.u.sahip, o, mail('hedef')));
    for (const other of [orphan.id, o.u.d.id, x.u.sahip.id]) {
      assert.equal((await accept(inv.tk.h, other)).result, 'invalid');
    }
    assert.equal((await service.rpc('member_invite_accept', { p_token_hash: inv.tk.h, p_user: null })).data[0].result, 'invalid');
    assert.equal(await member(o, orphan.id), null);
    assert.equal((await invite(inv.id)).status, 'pending');
  });

  test('MI-07 başka ofise bağlı hesap: kabul reddedilir (mevcut kural), davet bekler; yöneticiye farklı yanıt gitmez', async (t) => {
    if (skip) return t.skip(skip);
    const other = await fx.makeUser('baska');
    const email = (await service.auth.admin.getUserById(other.id)).data.user.email;
    assert.ifError((await service.from('organization_members').insert({ organization_id: x.id, user_id: other.id, role: 'agent', status: 'active' })).error);
    const inv = await ok(create(o.u.sahip, o, email));
    const seen0 = await lookup(inv.tk.h);
    assert.deepEqual([seen0.mode, seen0.acceptable], ['signin', false]);
    const r = await accept(inv.tk.h, other.id);
    assert.deepEqual([r.result, r.organization_id], ['unavailable', null]);
    assert.equal(await member(o, other.id), null);
    assert.equal((await invite(inv.id)).status, 'pending');
    // Yöneticinin gördüğü satır, hesabı olmayan bir davetle aynı alanlara sahip
    const seen = (await o.u.sahip.client.from(TABLE).select('status, last_sent_at').eq('id', inv.id).single()).data;
    assert.deepEqual(seen, { status: 'pending', last_sent_at: null });
  });

  test('MI-08 süresi dolan davet kabul edilemez; yeniden gönderim yeni bağlantı üretir, eskisi geçersiz kalır', async (t) => {
    if (skip) return t.skip(skip);
    const email = mail('sure');
    const inv = await ok(create(o.u.sahip, o, email));
    const user = await account(email);
    assert.ifError(
      (
        await service
          .from(TABLE)
          .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
          .eq('id', inv.id)
      ).error,
    );
    assert.equal((await lookup(inv.tk.h)).result, 'invalid');
    assert.equal((await accept(inv.tk.h, user.id)).result, 'invalid');
    assert.equal(await member(o, user.id), null);
    const next = token();
    const re = await service.rpc('org_member_invite_resend', { p_actor: o.u.y1.id, p_org: o.id, p_invite: inv.id, p_token_hash: next.h });
    assert.ifError(re.error);
    assert.ok(Date.parse(re.data[0].invite_expires_at) > Date.now() + 71 * 3_600_000);
    assert.equal((await invite(inv.id)).invited_by, o.u.y1.id);
    assert.equal((await accept(inv.tk.h, user.id)).result, 'invalid');
    assert.equal((await accept(next.h, user.id)).result, 'ok');
    assert.equal((await member(o, user.id)).role, 'agent');
  });

  test('MI-09 iptal edilen ve reddedilen davet kabul edilemez', async (t) => {
    if (skip) return t.skip(skip);
    const e1 = mail('iptal');
    const e2 = mail('ret');
    const a = await ok(create(p.u.sahip, p, e1));
    const b = await ok(create(p.u.sahip, p, e2));
    const [u1, u2] = [await account(e1), await account(e2)];
    assert.ifError((await service.rpc('org_member_invite_revoke', { p_actor: p.u.sahip.id, p_org: p.id, p_invite: a.id })).error);
    assert.equal((await invite(a.id)).status, 'revoked');
    assert.equal((await accept(a.tk.h, u1.id)).result, 'invalid');
    assert.equal((await service.rpc('member_invite_decline', { p_token_hash: b.tk.h })).data, 'ok');
    assert.equal((await invite(b.id)).status, 'declined');
    assert.equal((await accept(b.tk.h, u2.id)).result, 'invalid');
    assert.equal((await service.rpc('member_invite_decline', { p_token_hash: b.tk.h })).data, 'invalid');
    assert.equal(await member(p, u1.id), null);
    assert.equal(await member(p, u2.id), null);
    assert.equal((await audits(p, 'member_invite.revoked')).filter((x1) => x1.target_id === a.id).length, 1);
    assert.equal((await audits(p, 'member_invite.declined')).filter((x1) => x1.target_id === b.id).length, 1);
    // Kapanan davetten sonra aynı e-posta yeniden davet edilebilir
    await ok(create(p.u.sahip, p, e1));
  });

  test('MI-10 sahip / yönetici ayrımı ve yetkisiz işlemler', async (t) => {
    if (skip) return t.skip(skip);
    // Sahip rolüne yalnız sahip davet eder
    assert.ok(failed(await create(p.u.y1, p, mail('sahip'), 'owner'), 'owner_required'));
    const ownerInv = await ok(create(p.u.sahip, p, mail('sahip'), 'owner'));
    for (const fn of ['org_member_invite_revoke', 'org_member_invite_resend']) {
      const args = { p_actor: p.u.y1.id, p_org: p.id, p_invite: ownerInv.id, ...(fn.endsWith('resend') ? { p_token_hash: token().h } : {}) };
      assert.ok(failed(await service.rpc(fn, args), 'owner_required'), fn);
    }
    // Yönetici, başka yöneticinin açtığı yönetici davetini yönetemez; kendi açtığını ve sahip her ikisini yönetir
    const adminInv = await ok(create(p.u.y1, p, mail('yonetici'), 'admin'));
    assert.ok(failed(await service.rpc('org_member_invite_revoke', { p_actor: p.u.y2.id, p_org: p.id, p_invite: adminInv.id }), 'admin_peer_forbidden'));
    assert.ok(
      failed(
        await service.rpc('org_member_invite_resend', { p_actor: p.u.y2.id, p_org: p.id, p_invite: adminInv.id, p_token_hash: token().h }),
        'admin_peer_forbidden',
      ),
    );
    assert.equal((await invite(adminInv.id)).token_hash, adminInv.tk.h);
    // Yönetici, danışman davetini (başkası açmış olsa da) yönetir
    const agentInv = await ok(create(p.u.y1, p, mail('danisman')));
    assert.ifError((await service.rpc('org_member_invite_revoke', { p_actor: p.u.y2.id, p_org: p.id, p_invite: agentInv.id })).error);
    // Danışman, başka ofisin sahibi, ofissiz hesap: hiçbir davet işlemi
    for (const actor of [p.u.d, x.u.sahip, orphan]) {
      assert.ok(failed(await create(actor, p, mail('yetkisiz')), 'forbidden'));
      assert.ok(failed(await service.rpc('org_member_invite_revoke', { p_actor: actor.id, p_org: p.id, p_invite: adminInv.id }), 'forbidden'));
      assert.ok(
        failed(await service.rpc('org_member_invite_resend', { p_actor: actor.id, p_org: p.id, p_invite: adminInv.id, p_token_hash: token().h }), 'forbidden'),
      );
    }
    // Başka ofisin daveti kendi ofisi üzerinden yönetilemez
    assert.ok(failed(await service.rpc('org_member_invite_revoke', { p_actor: x.u.sahip.id, p_org: x.id, p_invite: adminInv.id }), 'not_found'));
    assert.ifError((await service.rpc('org_member_invite_revoke', { p_actor: p.u.sahip.id, p_org: p.id, p_invite: adminInv.id })).error);
    // Daveti açan yetkisini kaybederse davet geçersiz olur; yetkili biri yeniden gönderince geçerlidir
    const email = mail('yetki');
    const inv = await ok(create(p.u.y2, p, email));
    const user = await account(email);
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', p.id).eq('user_id', p.u.y2.id)).error);
    assert.equal((await lookup(inv.tk.h)).result, 'invalid');
    assert.equal((await accept(inv.tk.h, user.id)).result, 'invalid');
    assert.equal(await member(p, user.id), null);
    assert.ifError((await service.from('organization_members').update({ status: 'active' }).eq('organization_id', p.id).eq('user_id', p.u.y2.id)).error);
    assert.equal((await lookup(inv.tk.h)).result, 'ok');
  });

  test('MI-11 aynı e-postaya tek bekleyen davet (eşzamanlı isteklerde de); mevcut üye davet edilemez', async (t) => {
    if (skip) return t.skip(skip);
    const email = mail('tek');
    await ok(create(p.u.sahip, p, email));
    assert.ok(failed(await create(p.u.sahip, p, email), 'invite_exists'));
    assert.ok(failed(await create(p.u.y1, p, `  ${email.toUpperCase()} `), 'invite_exists'));
    // Başka ofis aynı e-postayı davet edebilir (ofisler birbirini görmez)
    await ok(create(x.u.sahip, x, email));
    const race = mail('yaris');
    const results = await Promise.all(Array.from({ length: 6 }, () => create(p.u.sahip, p, race)));
    assert.equal(results.filter((r) => !r.error).length, 1);
    assert.ok(
      results.filter((r) => r.error).every((r) => failed(r, 'invite_exists')),
      results.map(errOf).join(' | '),
    );
    assert.equal((await service.from(TABLE).select('id').eq('organization_id', p.id).eq('email', race)).data.length, 1);
    const memberEmail = (await service.auth.admin.getUserById(p.u.d.id)).data.user.email;
    assert.ok(failed(await create(p.u.sahip, p, memberEmail), 'member_exists'));
    for (const bad of ['', 'eposta-degil', 'a@b', `${'a'.repeat(250)}@example.test`, '+etiket@example.test', '..@gmail.com', 'kisi@example.test.']) {
      assert.ok(failed(await create(p.u.sahip, p, bad), 'invalid_invite'), bad);
    }
    assert.ok(failed(await create(p.u.sahip, p, mail('ad'), 'agent', token(), 'x'), 'invalid_invite'));
    assert.ok(failed(await create(p.u.sahip, p, mail('ozet'), 'agent', { h: 'kisa' }), 'invalid_invite'));
  });

  test('MI-12 koltuk: bekleyen davet koltuk ayırır (hesap var / yok fark etmez); iptal ve süre dolumu boşaltır', async (t) => {
    if (skip) return t.skip(skip);
    // Başlangıç: 3 koltuk, 2 aktif üye → 1 davet
    const existingEmail = (await account(mail('koltuk-var'))).email;
    const first = await ok(create(small.u.sahip, small, existingEmail));
    assert.ok(failed(await create(small.u.sahip, small, mail('koltuk-yok')), 'plan_limit_users'));
    assert.ok(failed(await create(small.u.sahip, small, (await account(mail('koltuk-var2'))).email), 'plan_limit_users'));
    // İptal koltuğu boşaltır
    await revoke(small.u.sahip, small, first.id);
    const second = await ok(create(small.u.sahip, small, mail('koltuk')));
    assert.ok(failed(await create(small.u.sahip, small, mail('koltuk-dolu')), 'plan_limit_users'));
    // Süresi dolan davet koltuk tutmaz; koltuk başkasına verilince yenilenemez
    assert.ifError(
      (
        await service
          .from(TABLE)
          .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
          .eq('id', second.id)
      ).error,
    );
    const third = await ok(create(small.u.sahip, small, mail('koltuk-3')));
    assert.ok(
      failed(
        await service.rpc('org_member_invite_resend', { p_actor: small.u.sahip.id, p_org: small.id, p_invite: second.id, p_token_hash: token().h }),
        'plan_limit_users',
      ),
    );
    // Ayrılan koltukla kabul: 2 aktif + 1 bekleyen = 3; davetli kabul edince 3 aktif
    const thirdUser = await account((await invite(third.id)).email);
    assert.equal((await accept(third.tk.h, thirdUser.id)).result, 'ok');
    assert.equal((await member(small, thirdUser.id)).status, 'active');
    assert.ok(failed(await create(small.u.sahip, small, mail('koltuk-son')), 'plan_limit_users'));
  });

  test('MI-12b koltuk kuralı her üyelik yolunda: bekleyen davet varken sistem yoluyla ekleme ve devre dışı üyeyi etkinleştirme sınırı aşamaz', async (t) => {
    if (skip) return t.skip(skip);
    // tiny: 3 koltuk, 1 aktif (sahip). Sistem yoluyla bir danışman + bir bekleyen davet = 3
    const agent = await fx.makeUser('koltuk-uye');
    const add = (u) =>
      service.from('organization_members').insert({ organization_id: tiny.id, user_id: u.id, role: 'agent', status: 'active' }).select('user_id');
    assert.ifError((await add(agent)).error);
    const inv = await ok(create(tiny.u.sahip, tiny, mail('ayrilan')));
    // Davetin ayırdığı koltuk başka yoldan kullanılamaz
    const filler = await fx.makeUser('dolgu');
    assert.ok(failed(await add(filler), 'plan_limit_users'), 'sistem yoluyla ekleme bekleyen daveti saymalı');
    assert.equal(await member(tiny, filler.id), null);
    // Devre dışı üye: koltuğu boşalır; yerine davet açılınca yeniden etkinleştirilemez
    assert.ifError((await setMember(tiny, agent.id, { status: 'disabled' })).error);
    const inv2 = await ok(create(tiny.u.sahip, tiny, mail('ayrilan-2')));
    for (const client of [service, tiny.u.sahip.client]) {
      const r = await client.from('organization_members').update({ status: 'active' }).eq('organization_id', tiny.id).eq('user_id', agent.id).select('user_id');
      assert.ok(failed(r, 'plan_limit_users'), errOf(r) || 'ETKİNLEŞTİ');
    }
    assert.equal((await member(tiny, agent.id)).status, 'disabled');
    // Rol değişikliği (aktiflik değişmeden) koltuk kuralına takılmaz
    assert.ifError((await setMember(tiny, agent.id, { role: 'editor' })).error);
    // Davet iptal edilince koltuk boşalır: etkinleştirme geçer
    await revoke(tiny.u.sahip, tiny, inv2.id);
    assert.ifError((await setMember(tiny, agent.id, { status: 'active' })).error);
    assert.equal((await member(tiny, agent.id)).status, 'active');
    await revoke(tiny.u.sahip, tiny, inv.id);
    assert.ifError((await service.from('organization_members').delete().eq('organization_id', tiny.id).eq('user_id', agent.id)).error);
  });

  test('MI-12c eşzamanlı davetler koltuk sınırını aşamaz (atomik sayım)', async (t) => {
    if (skip) return t.skip(skip);
    // tiny: 3 koltuk, 1 aktif → aynı anda gelen 6 davetten en çok 2'si açılır
    const results = await Promise.all(Array.from({ length: 6 }, (_, k) => create(tiny.u.sahip, tiny, mail(`es-${k}`))));
    assert.equal(results.filter((r) => !r.error).length, 2, results.map(errOf).join(' | '));
    assert.ok(
      results.filter((r) => r.error).every((r) => failed(r, 'plan_limit_users')),
      results.map(errOf).join(' | '),
    );
    const pending = (await service.from(TABLE).select('id').eq('organization_id', tiny.id).eq('status', 'pending')).data;
    assert.equal(pending.length, 2);
    // Eşzamanlı kabul + sistem yoluyla ekleme: toplam aktif üye sınırı (3) aşılmaz
    const users = [];
    for (const r of results.filter((x) => !x.error)) users.push({ tk: r.tk, user: await account(r.data[0].invite_email) });
    const extra = await fx.makeUser('es-dolgu');
    const [a1, a2, ins] = await Promise.all([
      accept(users[0].tk.h, users[0].user.id),
      accept(users[1].tk.h, users[1].user.id),
      service.from('organization_members').insert({ organization_id: tiny.id, user_id: extra.id, role: 'agent', status: 'active' }).select('user_id'),
    ]);
    assert.deepEqual([a1.result, a2.result], ['ok', 'ok']);
    assert.ok(failed(ins, 'plan_limit_users'), errOf(ins) || 'EKLENDİ');
    assert.equal((await service.from('organization_members').select('user_id').eq('organization_id', tiny.id).eq('status', 'active')).data.length, 3);
  });

  test('MI-12d kabul anında plan sınırı (plan düşürülmüş): üyelik oluşmaz, davet beklemeye döner; yer açılınca aynı bağlantı çalışır', async (t) => {
    if (skip) return t.skip(skip);
    const email = mail('dusen');
    const inv = await ok(create(down.u.sahip, down, email));
    const user = await account(email);
    const plan = (id) => service.from('subscriptions').update({ plan_id: id }).eq('organization_id', down.id);
    assert.ifError((await plan('baslangic')).error); // 4 aktif üye, sınır 3
    const r = await accept(inv.tk.h, user.id);
    assert.deepEqual([r.result, r.organization_id], ['plan_limit', null]);
    assert.equal(await member(down, user.id), null);
    const stored = await invite(inv.id);
    assert.deepEqual([stored.status, stored.accepted_user_id, stored.accepted_at], ['pending', null, null]);
    assert.ifError((await plan('kurumsal')).error);
    assert.equal((await accept(inv.tk.h, user.id)).result, 'ok');
    assert.equal((await member(down, user.id)).status, 'active');
  });

  test('MI-13 ofis başına saatte 20 davet; sınır başka ofisi etkilemez', async (t) => {
    if (skip) return t.skip(skip);
    for (let i = 0; i < 20; i++) await ok(create(big.u.sahip, big, mail('hiz')));
    assert.ok(failed(await create(big.u.sahip, big, mail('hiz')), 'rate_limited'));
    const any = (await service.from(TABLE).select('id').eq('organization_id', big.id).limit(1)).data[0].id;
    assert.ok(
      failed(await service.rpc('org_member_invite_resend', { p_actor: big.u.sahip.id, p_org: big.id, p_invite: any, p_token_hash: token().h }), 'rate_limited'),
    );
    await ok(create(x.u.sahip, x, mail('hiz-diger')));
  });

  test('MI-13b alıcı başına sınır: aynı ofisten aynı alıcıya 24 saatte 3 gönderim; takma adlar aynı alıcıdır; beş başka ofis gönderdiyse altıncı gönderemez', async (t) => {
    if (skip) return t.skip(skip);
    const tag = `alici${run}`;
    // Aç → iptal et döngüsü, her seferinde aynı posta kutusunun başka bir yazımıyla: 3. gönderimden sonrası reddedilir
    const aliases = [`${tag}@example.test`, `${tag}+is@example.test`, `${tag.toUpperCase()}+2@Example.test`];
    for (const a of aliases) await revoke(lim.u.sahip, lim, (await ok(create(lim.u.sahip, lim, a))).id);
    const fourth = await create(lim.u.sahip, lim, `${tag}+yeni@example.test`);
    assert.ok(failed(fourth, 'rate_limited'), errOf(fourth) || 'GÖNDERİLDİ');
    assert.ok(!/alıcı|recipient|email|24/i.test(fourth.error.message));
    // Gmail: nokta ve +etiket aynı kutudur
    const g = `g.${run}.kutu`;
    for (const a of [`${g}@gmail.com`, `${g.replaceAll('.', '')}+x@gmail.com`, `${g}@googlemail.com`])
      await revoke(lim.u.sahip, lim, (await ok(create(lim.u.sahip, lim, a))).id);
    assert.ok(failed(await create(lim.u.sahip, lim, `g${run}kutu+son@gmail.com`), 'rate_limited'));
    // Yeniden gönderim de sayılır: 1 açma + 2 yeniden gönderim, 3. yeniden gönderim reddedilir
    const other = await ok(create(lim.u.sahip, lim, mail('alici-2')));
    const resend = () => service.rpc('org_member_invite_resend', { p_actor: lim.u.sahip.id, p_org: lim.id, p_invite: other.id, p_token_hash: token().h });
    assert.ifError((await resend()).error);
    assert.ifError((await resend()).error);
    assert.ok(failed(await resend(), 'rate_limited'));
    // Başka bir ofis aynı kurbana kendi sınırı içinde gönderebilir (iki ofis birleşip kurbanı herkese kapatamaz)
    await revoke(x.u.sahip, x, (await ok(create(x.u.sahip, x, `${tag}+x@example.test`))).id);
    // Bir alıcıya aynı gün beş BAŞKA ofis gönderdiyse altıncı ofis gönderemez; dört ofis engel değildir
    const crowd = `kalabalik${run}@example.test`;
    const senders = [o, p, x, small, big];
    const log = (org) => service.from('organization_member_invite_sends').insert({ organization_id: org.id, email: crowd, email_key: crowd });
    for (const org of senders.slice(0, 4)) assert.ifError((await log(org)).error);
    await revoke(down.u.sahip, down, (await ok(create(down.u.sahip, down, crowd))).id);
    assert.ifError((await log(senders[4])).error);
    assert.ok(failed(await create(lim.u.sahip, lim, crowd), 'rate_limited'));
    // Sınır alıcıya özeldir: başka adrese davet sürer
    await ok(create(down.u.sahip, down, mail('alici-3')));
  });

  test('MI-13c bağlantı (IP) başına saatte 10 gönderim; başka adresten gönderim sürer', async (t) => {
    if (skip) return t.skip(skip);
    const ip = `ip-${run}-gonderen`;
    const send = (address) => create(lim2.u.sahip, lim2, mail('ip'), 'agent', token(), 'Davetli Kişi', address);
    // Ofisin saatlik sayacı (20) önceki testle dolmasın diye ayrı ofis kullanılır
    for (let k = 0; k < 10; k++) await revoke(lim2.u.sahip, lim2, (await ok(send(ip))).id);
    assert.ok(failed(await send(ip), 'rate_limited'));
    await ok(send(`ip-${run}-baska`));
    // Gönderim kaydı istemciye kapalıdır
    for (const c of [lim2.u.sahip.client, orphan.client]) {
      const r = await c.from('organization_member_invite_sends').select('id');
      assert.ok(r.error || r.data.length === 0);
      assert.ok((await c.from('organization_member_invite_sends').insert({ organization_id: lim2.id, email: 'x@example.test' })).error);
    }
    assert.ok(
      failed(
        await lim2.u.sahip.client.rpc('_member_invite_send_blocked', { p_org: lim2.id, p_email: 'x@example.test', p_ip_hash: null }),
        'permission denied|42501|PGRST202',
      ),
    );
  });

  test('MI-14 oturum açmış kullanıcı üyelik satırını doğrudan ekleyemez; rol değişikliği ve çıkarma sürer', async (t) => {
    if (skip) return t.skip(skip);
    const loose = await fx.makeUser('dogrudan');
    for (const c of [p.u.sahip.client, p.u.y1.client]) {
      const r = await c.from('organization_members').insert({ organization_id: p.id, user_id: loose.id, role: 'agent', status: 'active' }).select('user_id');
      assert.ok(failed(r, 'member_invite_required'), errOf(r) || 'EKLENDİ');
    }
    assert.equal(await member(p, loose.id), null);
    // Sistem yolu (ofis açılışı vb.) ve mevcut üyeyi yönetme değişmedi
    assert.ifError((await service.from('organization_members').insert({ organization_id: p.id, user_id: loose.id, role: 'viewer', status: 'active' })).error);
    const up = await p.u.sahip.client.from('organization_members').update({ role: 'agent' }).eq('organization_id', p.id).eq('user_id', loose.id).select('role');
    assert.ifError(up.error);
    assert.deepEqual(up.data, [{ role: 'agent' }]);
    const del = await p.u.sahip.client.from('organization_members').delete().eq('organization_id', p.id).eq('user_id', loose.id).select('user_id');
    assert.ifError(del.error);
    assert.equal(del.data.length, 1);
  });

  test('MI-15 kabul / ret denemeleri IP başına sınırlıdır: 10 başarısız denemeden sonra geçerli bağlantı da bekler', async (t) => {
    if (skip) return t.skip(skip);
    const ip = `ip-${run}-sinir`;
    const email = mail('sinir');
    const inv = await ok(create(p.u.sahip, p, email));
    const user = await account(email);
    for (let i = 0; i < 10; i++) assert.equal((await accept(token().h, user.id, ip)).result, 'invalid');
    assert.equal((await accept(inv.tk.h, user.id, ip)).result, 'rate_limited');
    assert.equal((await lookup(inv.tk.h, ip)).result, 'rate_limited');
    assert.equal((await service.rpc('member_invite_decline', { p_token_hash: inv.tk.h, p_ip_hash: ip })).data, 'rate_limited');
    assert.equal(await member(p, user.id), null);
    // Başka adresten aynı bağlantı çalışır
    assert.equal((await accept(inv.tk.h, user.id, `ip-${run}-temiz`)).result, 'ok');
  });
  test('MI-16 iki adımlı doğrulaması kurulu hesap: şifre tek başına yetmez; kod doğrulanmadan üyelik oluşmaz', async (t) => {
    if (skip) return t.skip(skip);
    const email = mail('mfa');
    const inv = await ok(create(o.u.sahip, o, email));
    const user = await account(email);
    psql(
      `insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), '${user.id}', 'mi16', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP');`,
    );
    for (const aal2 of [false, null]) {
      const r = (await service.rpc('member_invite_accept', { p_token_hash: inv.tk.h, p_user: user.id, p_ip_hash: null, p_aal2: aal2 })).data[0];
      assert.deepEqual([r.result, r.organization_id], ['mfa_required', null]);
    }
    // Parametre hiç verilmezse de (varsayılan) reddedilir
    assert.equal((await service.rpc('member_invite_accept', { p_token_hash: inv.tk.h, p_user: user.id })).data[0].result, 'mfa_required');
    assert.equal(await member(o, user.id), null);
    assert.equal((await invite(inv.id)).status, 'pending');
    // Doğrulanmamış (kurulumu yarım) etken engel değildir; doğrulanmış etken için sunucu kodu doğruladıysa kabul edilir
    assert.equal((await accept(inv.tk.h, user.id, null, true)).result, 'ok');
    assert.equal((await member(o, user.id)).status, 'active');
    psql(`delete from auth.mfa_factors where user_id = '${user.id}';`);
  });
});
