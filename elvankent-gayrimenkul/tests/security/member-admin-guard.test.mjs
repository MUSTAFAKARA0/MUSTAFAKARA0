// G-3 — Ekip yönetimi: yönetici başka yöneticiyi yönetemez (supabase/pending/20270315000001_member_admin_guard.sql)
// Hedef "yönetici" ise rolünü / durumunu değiştirmek ve üyeliğini silmek yalnız ofis sahibindedir. Denemeler doğrudan
// veri API'siyle (sunucu eylemi olmadan) yapılır: kural veritabanındadır.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('mg');
const { service } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let o;
let dis;

const member = async (org, id) =>
  (await service.from('organization_members').select('role, status').eq('organization_id', org).eq('user_id', id).maybeSingle()).data;
const patch = (client, org, id, values) => client.from('organization_members').update(values).eq('organization_id', org).eq('user_id', id).select('user_id');
const remove = (client, org, id) => client.from('organization_members').delete().eq('organization_id', org).eq('user_id', id).select('user_id');
const applied = (r) => !r.error && (r.data ?? []).length === 1;
const peerForbidden = (r) => Boolean(r.error) && /admin_peer_forbidden/.test(`${r.error.message} ${r.error.code}`);
const reset = async (org, id, role = 'admin') => {
  const r = await service
    .from('organization_members')
    .upsert({ organization_id: org, user_id: id, role, status: 'active' }, { onConflict: 'organization_id,user_id' });
  assert.ifError(r.error);
};

before(async () => {
  if (skip) return;
  o = await fx.makeOrg('m', { sahip: 'owner', y1: 'admin', y2: 'admin', d1: 'agent', d2: 'agent', e: 'editor' });
  dis = await fx.makeOrg('m-dis', { sahip: 'owner', y: 'admin' });
  // Kural kurulu mu: yönetici → yönetici rol değişikliği reddedilmeli
  const probe = await patch(o.u.y1.client, o.id, o.u.y2.id, { role: 'agent' });
  if (applied(probe)) {
    await reset(o.id, o.u.y2.id);
    if (process.env.CI) throw new Error("CI: ekip yönetimi migration'ı (MG) uygulanmamış: yönetici başka yöneticinin rolünü değiştirebildi");
    skip = "Ekip yönetimi migration'ı (MG) bu veritabanında uygulanmamış (supabase/pending)";
  }
});

after(async () => {
  if (fx.missing) return;
  await fx.cleanup();
});

describe('G-3 yönetici başka yöneticiyi yönetemez', { concurrency: false }, () => {
  test('MG-01 yönetici → yönetici: rol düşürme reddedilir (her hedef rol için), satır değişmez', async (t) => {
    if (skip) return t.skip(skip);
    for (const role of ['agent', 'editor', 'viewer']) {
      const r = await patch(o.u.y1.client, o.id, o.u.y2.id, { role });
      assert.ok(peerForbidden(r), `${role}: ${r.error ? r.error.message : 'KABUL EDİLDİ'}`);
    }
    assert.deepEqual(await member(o.id, o.u.y2.id), { role: 'admin', status: 'active' });
  });

  test('MG-02 yönetici → yönetici: devre dışı bırakma reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    assert.ok(peerForbidden(await patch(o.u.y1.client, o.id, o.u.y2.id, { status: 'disabled' })));
    assert.ok(peerForbidden(await patch(o.u.y1.client, o.id, o.u.y2.id, { role: 'agent', status: 'disabled' })));
    assert.deepEqual(await member(o.id, o.u.y2.id), { role: 'admin', status: 'active' });
  });

  test('MG-03 yönetici → yönetici: ofisten çıkarma reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    assert.ok(peerForbidden(await remove(o.u.y1.client, o.id, o.u.y2.id)));
    assert.deepEqual(await member(o.id, o.u.y2.id), { role: 'admin', status: 'active' });
  });

  test('MG-04 devre dışı yönetici de korunur: yönetici onu etkinleştiremez, silemez, rolünü değiştiremez', async (t) => {
    if (skip) return t.skip(skip);
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', o.id).eq('user_id', o.u.y2.id)).error);
    try {
      assert.ok(peerForbidden(await patch(o.u.y1.client, o.id, o.u.y2.id, { status: 'active' })));
      assert.ok(peerForbidden(await patch(o.u.y1.client, o.id, o.u.y2.id, { role: 'agent' })));
      assert.ok(peerForbidden(await remove(o.u.y1.client, o.id, o.u.y2.id)));
      assert.deepEqual(await member(o.id, o.u.y2.id), { role: 'admin', status: 'disabled' });
      // Devre dışı yönetici kimseyi yönetemez
      assert.equal(applied(await patch(o.u.y2.client, o.id, o.u.d1.id, { role: 'editor' })), false);
      assert.deepEqual(await member(o.id, o.u.d1.id), { role: 'agent', status: 'active' });
    } finally {
      await reset(o.id, o.u.y2.id);
    }
  });

  test('MG-05 sahip → yönetici: düşürür, yeniden yükseltir, devre dışı bırakır, etkinleştirir, çıkarır', async (t) => {
    if (skip) return t.skip(skip);
    try {
      assert.ok(applied(await patch(o.u.sahip.client, o.id, o.u.y2.id, { role: 'agent' })));
      assert.ok(applied(await patch(o.u.sahip.client, o.id, o.u.y2.id, { role: 'admin' })));
      assert.ok(applied(await patch(o.u.sahip.client, o.id, o.u.y2.id, { status: 'disabled' })));
      assert.ok(applied(await patch(o.u.sahip.client, o.id, o.u.y2.id, { status: 'active' })));
      assert.ok(applied(await remove(o.u.sahip.client, o.id, o.u.y2.id)));
      assert.equal(await member(o.id, o.u.y2.id), null);
    } finally {
      await reset(o.id, o.u.y2.id);
    }
  });

  test('MG-06 yönetici → danışman / editör: mevcut yönetim hakları korunur (rol, durum, çıkarma)', async (t) => {
    if (skip) return t.skip(skip);
    try {
      assert.ok(applied(await patch(o.u.y1.client, o.id, o.u.d1.id, { role: 'editor' })));
      assert.ok(applied(await patch(o.u.y1.client, o.id, o.u.d1.id, { status: 'disabled' })));
      assert.ok(applied(await patch(o.u.y1.client, o.id, o.u.d1.id, { status: 'active' })));
      assert.ok(applied(await remove(o.u.y1.client, o.id, o.u.e.id)));
    } finally {
      await reset(o.id, o.u.d1.id, 'agent');
      await reset(o.id, o.u.e.id, 'editor');
    }
  });

  test('MG-07 yönetici → sahip ve yönetici → kendisi: önceki kurallar sürer', async (t) => {
    if (skip) return t.skip(skip);
    for (const r of [
      await patch(o.u.y1.client, o.id, o.u.sahip.id, { role: 'admin' }),
      await patch(o.u.y1.client, o.id, o.u.sahip.id, { status: 'disabled' }),
      await remove(o.u.y1.client, o.id, o.u.sahip.id),
      await patch(o.u.y1.client, o.id, o.u.y1.id, { role: 'owner' }),
      await remove(o.u.y1.client, o.id, o.u.y1.id),
    ])
      assert.equal(applied(r), false);
    assert.deepEqual(await member(o.id, o.u.sahip.id), { role: 'owner', status: 'active' });
    assert.deepEqual(await member(o.id, o.u.y1.id), { role: 'admin', status: 'active' });
  });

  test('MG-08 danışman ve editör hiçbir üyeliği değiştiremez (yönetici satırı dahil)', async (t) => {
    if (skip) return t.skip(skip);
    for (const who of [o.u.d1, o.u.e]) {
      assert.equal(applied(await patch(who.client, o.id, o.u.y2.id, { role: 'agent' })), false);
      assert.equal(applied(await remove(who.client, o.id, o.u.y2.id)), false);
      assert.equal(applied(await patch(who.client, o.id, o.u.d2.id, { status: 'disabled' })), false);
    }
    assert.deepEqual(await member(o.id, o.u.y2.id), { role: 'admin', status: 'active' });
    assert.deepEqual(await member(o.id, o.u.d2.id), { role: 'agent', status: 'active' });
  });

  test('MG-09 ofisler arası: başka ofisin sahibi ve yöneticisi bu ofisin yöneticisine dokunamaz', async (t) => {
    if (skip) return t.skip(skip);
    for (const who of [dis.u.sahip, dis.u.y]) {
      assert.equal(applied(await patch(who.client, o.id, o.u.y2.id, { role: 'agent' })), false);
      assert.equal(applied(await patch(who.client, o.id, o.u.y2.id, { status: 'disabled' })), false);
      assert.equal(applied(await remove(who.client, o.id, o.u.y2.id)), false);
    }
    assert.deepEqual(await member(o.id, o.u.y2.id), { role: 'admin', status: 'active' });
  });

  test('MG-10 rol değişince kural da değişir: düşürülen yönetici korunmaz; yükseltilen danışman korunur', async (t) => {
    if (skip) return t.skip(skip);
    try {
      // Sahip y2'yi danışman yapar → y1 artık onu yönetebilir
      assert.ok(applied(await patch(o.u.sahip.client, o.id, o.u.y2.id, { role: 'agent' })));
      assert.ok(applied(await patch(o.u.y1.client, o.id, o.u.y2.id, { status: 'disabled' })));
      assert.ok(applied(await patch(o.u.y1.client, o.id, o.u.y2.id, { status: 'active' })));
      // Sahip d2'yi yönetici yapar → y1 artık ona dokunamaz
      assert.ok(applied(await patch(o.u.sahip.client, o.id, o.u.d2.id, { role: 'admin' })));
      assert.ok(peerForbidden(await patch(o.u.y1.client, o.id, o.u.d2.id, { role: 'agent' })));
      assert.ok(peerForbidden(await remove(o.u.y1.client, o.id, o.u.d2.id)));
    } finally {
      await reset(o.id, o.u.y2.id);
      await reset(o.id, o.u.d2.id, 'agent');
    }
  });

  test('MG-11 sistem yolu (service_role) etkilenmez; ofis silinirken yönetici üyelikleri zincirleme silinir', async (t) => {
    if (skip) return t.skip(skip);
    const tmp = await fx.makeOrg('m-sil', { sahip: 'owner', y1: 'admin', y2: 'admin' });
    assert.ifError((await service.from('organization_members').update({ role: 'agent' }).eq('organization_id', tmp.id).eq('user_id', tmp.u.y2.id)).error);
    assert.ifError((await service.from('organization_members').update({ role: 'admin' }).eq('organization_id', tmp.id).eq('user_id', tmp.u.y2.id)).error);
    assert.ifError((await service.from('organizations').delete().eq('id', tmp.id)).error);
    assert.equal(await member(tmp.id, tmp.u.y1.id), null);
  });
});
