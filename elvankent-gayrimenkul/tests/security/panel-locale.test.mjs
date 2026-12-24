// PD · Panel dili kişinin hesabında (supabase/pending/20270617000002_panel_locale.sql). Gerçek (yerel) Supabase; geçici ofis kurar ve siler.
//
//   PD-01  Kişi kendi panel dilini yazar ve okur; varsayılan boştur
//   PD-02  Başkasının dilini değiştiremez (ekip arkadaşı, başka ofis, ofis sahibi dahil); ziyaretçi okuyamaz ve yazamaz
//   PD-03  Yalnız tr / en; yeni sütun yetkisi öteki sütunları açmaz (süper yönetici ve şifre bayrağı yazılamaz)
//
// PD uygulanmamış veritabanında atlanır; CI'da atlanmaz, hata verir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('pd');
const { service } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let A;
let B;
const dil = async (id) => (await service.from('profiles').select('panel_locale').eq('id', id).single()).data.panel_locale;
const yaz = (c, id, alanlar) => c.from('profiles').update(alanlar).eq('id', id).select('id');

before(async () => {
  if (skip) return;
  const var_ = await service.from('profiles').select('panel_locale').limit(1);
  if (var_.error) {
    if (process.env.CI) throw new Error('CI: PD bekleyen migration (panel_locale) uygulanmamış');
    skip = 'PD bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  A = await fx.makeOrg('a', { owner: 'owner', agent: 'agent' });
  B = await fx.makeOrg('b', { owner: 'owner' });
});
after(async () => {
  if (!fx.missing) await fx.cleanup();
});

describe('PD panel dili', () => {
  test('PD-01 kişi kendi dilini yazar ve okur; varsayılan boş', async (t) => {
    if (skip) return t.skip(skip);
    const u = A.u.agent;
    assert.equal(await dil(u.id), null);
    for (const d of ['en', 'tr', null, 'en']) {
      const r = await yaz(u.client, u.id, { panel_locale: d });
      assert.ifError(r.error);
      assert.equal(r.data.length, 1);
      assert.equal((await u.client.from('profiles').select('panel_locale').eq('id', u.id).single()).data.panel_locale, d);
    }
  });
  test('PD-02 başkasının dili değiştirilemez; ziyaretçi okuyamaz ve yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    for (const c of [A.u.owner, B.u.owner]) assert.equal((await yaz(c.client, A.u.agent.id, { panel_locale: 'tr' })).data?.length ?? 0, 0);
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    assert.equal((await yaz(anon, A.u.agent.id, { panel_locale: 'tr' })).error?.code, '42501');
    assert.equal((await anon.from('profiles').select('panel_locale').limit(1)).error?.code, '42501');
    assert.equal((await B.u.owner.client.from('profiles').select('panel_locale').eq('id', A.u.agent.id)).data.length, 0, 'başka ofis profili görmez');
    assert.equal(await dil(A.u.agent.id), 'en');
  });
  test('PD-03 yalnız tr / en; öteki sütunlar yazılamaz', async (t) => {
    if (skip) return t.skip(skip);
    const u = A.u.agent;
    for (const d of ['de', 'EN', '', 'x'.repeat(100)]) assert.equal((await yaz(u.client, u.id, { panel_locale: d })).error?.code, '23514', d.slice(0, 5));
    for (const alan of [{ is_super_admin: true }, { password_change_required: false }, { panel_locale: 'tr', is_super_admin: true }]) assert.equal((await yaz(u.client, u.id, alan)).error?.code, '42501');
    assert.equal(await dil(u.id), 'en');
  });
});
