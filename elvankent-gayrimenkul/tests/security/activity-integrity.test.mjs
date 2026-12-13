/**
 * P2-E · Etkinlik kaydı bütünlüğü ve talep devri kaydı — veritabanı güvenlik testleri (yalnız yerel Supabase, sentetik veri).
 *
 * Bu dosya önce düzeltme OLMADAN çalıştırılıp açığın varlığını gösterir (AI-01…03 başarısız olur), ardından düzeltmeyi kanıtlar.
 *
 *   AI-01  istemci başkası adına etkinlik ekleyemez (created_by zorla çağıran)
 *   AI-02  istemci geriye / ileri tarihli etkinlik ekleyemez (created_at zorla now())
 *   AI-03  istemci sistem türü (status_change / system) ekleyemez
 *   AI-04  istemci etkinliği güncelleyemez, silemez, upsert ile ezemez
 *   AI-05  izin verilen türler (note / call / whatsapp / email / meeting) çalışmaya devam eder
 *   AI-05b ziyaretçi, karışık toplu ekleme, boş tür, istemci üst verisi reddedilir / silinir; sunucu anahtarı güvenilir yol;
 *          durum değişikliği kaydı işlemi yapana yazılır
 *
 * Talep devri kaydı (sorumlu değişikliğiyle aynı işlemde, yalnız gerçek değişiklikte, geriye dönük kayıt yok):
 *   AI-06  ilk atama · devir · atamanın kaldırılması; işlemi yapan ve zaman doğru
 *   AI-07  aynı kişiye tekrar atama ve sorumlu dışı güncelleme kayıt üretmez
 *   AI-08  ardışık devirler: kayıtlar sıralı ve zincirli (her kaydın 'from'u bir öncekinin 'to'su)
 *   AI-09  eşzamanlı devirler: kayıp / çift yok, zincir ve son durum tutarlı; koşullu güncellemede yalnız biri kazanır
 *   AI-10  yetkisiz devir (kapsamı 'own' danışman, izleyici) ve ofisler arası girişim: değişiklik ve kayıt yok
 *   AI-11  yollar: panel yeni talep · panel güncelleme · müşteri sorumlusu değişince açık talepler · crm_transfer_ownership ·
 *          crm_claim_lead · web formu (atamasız: kayıt yok) · kullanıcısız sunucu işlemi ('system', kimseye atfedilmez)
 *   AI-12  eski sorumlu devirden sonra talebi ve kayıtlarını göremez ('own'); üyeliği kapatılan danışman kayıtları okuyamaz
 *   AI-13  kısıtlı abonelikte devir yine kaydedilir; birleştirme devir kayıtlarını korur; anonimleştirme (P2-A) üst veriyi
 *          temizler → devir geçmişi 'bilinmiyor' olur, satırlar silinmez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; etkinlik testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ai-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let n = 0;
let phoneSeq = 300;

async function makeUser(label) {
  const email = `ai-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', scope = 'all') {
  const org = await service
    .from('organizations')
    .insert({ slug: `aitest-${RUN}-${label}`, name: `Etkinlik ${label}`, reference_prefix: await freePrefix(service, 'E'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Etkinlik ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 310 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
async function leadFor(org, assigned = null) {
  const c = await service
    .from('customers')
    .insert({ organization_id: org, full_name: `Deneme ${++n}`, phone: phone(), assigned_to: assigned })
    .select('id')
    .single();
  assert.ifError(c.error);
  const l = await service.from('leads').insert({ organization_id: org, customer_id: c.data.id, assigned_to: assigned }).select('id').single();
  assert.ifError(l.error);
  return l.data.id;
}

const byId = async (id) => (await service.from('lead_activities').select('*').eq('id', id).single()).data;

after(async () => {
  if (missing) return;
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('AI etkinlik bütünlüğü', () => {
  let o;
  let lead;
  before(async () => {
    if (skip) return;
    o = await makeOrg('main', { owner: 'owner', a: 'agent', b: 'agent' });
    lead = await leadFor(o.id, null);
  });

  test('AI-01 başkası adına etkinlik eklenemez', async (t) => {
    if (skip) return t.skip(skip);
    const r = await o.u.a.client
      .from('lead_activities')
      .insert({ organization_id: o.id, lead_id: lead, kind: 'call', body: 'arama', created_by: o.u.b.id })
      .select('id, created_by')
      .single();
    // Ya reddedilir ya da sahibi çağırana çevrilir; hiçbir durumda b adına kayıt olmaz
    if (!r.error) assert.equal((await byId(r.data.id)).created_by, o.u.a.id, 'kayıt başkası (b) adına oluştu');
  });

  test('AI-02 geriye / ileri tarihli etkinlik eklenemez', async (t) => {
    if (skip) return t.skip(skip);
    for (const ms of [-3 * 86_400_000, 2 * 86_400_000]) {
      const when = new Date(Date.now() + ms).toISOString();
      const r = await o.u.a.client
        .from('lead_activities')
        .insert({ organization_id: o.id, lead_id: lead, kind: 'call', body: 'tarih', created_at: when })
        .select('id')
        .single();
      if (!r.error) {
        const got = Date.parse((await byId(r.data.id)).created_at);
        assert.ok(Math.abs(got - Date.now()) < 60_000, `kayıt ${when} tarihiyle oluştu`);
      }
    }
  });

  test('AI-03 istemci sistem türü ekleyemez', async (t) => {
    if (skip) return t.skip(skip);
    for (const kind of ['status_change', 'system']) {
      const r = await o.u.a.client
        .from('lead_activities')
        .insert({ organization_id: o.id, lead_id: lead, kind, body: null, metadata: { event: 'assignment', action: 'transfer', from: o.u.b.id, to: o.u.a.id } })
        .select('id')
        .single();
      assert.ok(r.error, `istemci ${kind} türünde kayıt ekleyebildi`);
    }
  });

  test('AI-04 güncelleme, silme ve upsert reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    const own = await service
      .from('lead_activities')
      .insert({ organization_id: o.id, lead_id: lead, kind: 'note', body: 'x', created_by: o.u.a.id })
      .select('*')
      .single();
    assert.ifError(own.error);
    const id = own.data.id;
    const up = await o.u.a.client.from('lead_activities').update({ created_at: '2020-01-01T00:00:00Z', kind: 'call' }).eq('id', id).select('id');
    assert.ok(up.error || up.data.length === 0, 'güncelleme yapılabildi');
    const del = await o.u.a.client.from('lead_activities').delete().eq('id', id).select('id');
    assert.ok(del.error || del.data.length === 0, 'silme yapılabildi');
    const ups = await o.u.a.client
      .from('lead_activities')
      .upsert({ ...own.data, created_at: '2020-01-01T00:00:00Z', kind: 'call', created_by: o.u.b.id })
      .select('id');
    assert.ok(ups.error, 'upsert ile kayıt ezilebildi');
    const now = await byId(id);
    assert.equal(now.kind, 'note');
    assert.equal(now.created_by, o.u.a.id);
    assert.equal(now.created_at, own.data.created_at);
  });

  test('AI-05 izin verilen türler çalışır, sahip ve zaman doğru', async (t) => {
    if (skip) return t.skip(skip);
    for (const kind of ['note', 'call', 'whatsapp', 'email', 'meeting']) {
      const r = await o.u.a.client
        .from('lead_activities')
        .insert({ organization_id: o.id, lead_id: lead, kind, body: `${kind} kaydı` })
        .select('id')
        .single();
      assert.ifError(r.error);
      const row = await byId(r.data.id);
      assert.equal(row.created_by, o.u.a.id, `${kind}: sahip çağıran olmalı`);
      assert.ok(Math.abs(Date.parse(row.created_at) - Date.now()) < 60_000);
    }
  });

  test('AI-05b ziyaretçi, toplu ekleme, tür boş, istemci kimliği, üst veri; sunucu anahtarı güvenilir yol', async (t) => {
    if (skip) return t.skip(skip);
    const anon = createClient(url, anonKey, opts);
    assert.ok((await anon.from('lead_activities').insert({ organization_id: o.id, lead_id: lead, kind: 'call', body: 'x' })).error, 'ziyaretçi ekleyemez');
    // Toplu: bir satır sistem türü → tamamı reddedilir (işlem bütünlüğü)
    const before = (await service.from('lead_activities').select('id').eq('lead_id', lead)).data.length;
    const batch = await o.u.a.client.from('lead_activities').insert([
      { organization_id: o.id, lead_id: lead, kind: 'call', body: 'toplu 1' },
      { organization_id: o.id, lead_id: lead, kind: 'system', body: null, metadata: { event: 'assignment' } },
    ]);
    assert.ok(batch.error, 'karışık toplu ekleme reddedilir');
    assert.equal((await service.from('lead_activities').select('id').eq('lead_id', lead)).data.length, before, 'hiçbir satır eklenmedi');
    assert.ok((await o.u.a.client.from('lead_activities').insert({ organization_id: o.id, lead_id: lead, kind: null, body: 'x' })).error, 'tür boş olamaz');
    // İstemcinin verdiği üst veri silinir (sahte devir bilgisi taşıyamaz)
    const m = await o.u.a.client
      .from('lead_activities')
      .insert({
        organization_id: o.id,
        lead_id: lead,
        kind: 'note',
        body: 'm',
        metadata: { event: 'assignment', action: 'transfer', from: o.u.b.id, to: o.u.a.id },
      })
      .select('id')
      .single();
    assert.ifError(m.error);
    assert.deepEqual((await byId(m.data.id)).metadata, {});
    // Sunucu anahtarı (güvenilir yol) tarih ve sahip verebilir — yalnız sunucu kodunda kullanılır, istemciye verilmez
    const sv = await service
      .from('lead_activities')
      .insert({ organization_id: o.id, lead_id: lead, kind: 'call', body: 'sunucu', created_by: o.u.b.id, created_at: '2026-01-01T00:00:00Z' })
      .select('id')
      .single();
    assert.ifError(sv.error);
    const row = await byId(sv.data.id);
    assert.deepEqual([row.created_by, row.created_at.slice(0, 10)], [o.u.b.id, '2026-01-01']);
    // RPC yolu: istemciye açık hiçbir fonksiyon etkinlik tablosuna kullanıcı girdisi yazmaz (yalnız durum değişikliği ve devir tetikleyicisi)
    const st = await o.u.owner.client.from('leads').update({ status: 'contacted' }).eq('id', lead).select('id');
    assert.ifError(st.error);
    const sc = (await service.from('lead_activities').select('kind, created_by, metadata').eq('lead_id', lead).eq('kind', 'status_change')).data;
    assert.ok(sc.length >= 1 && sc.every((x) => x.created_by === o.u.owner.id), 'durum değişikliği kaydı işlemi yapana yazılır');
  });
});

const assignLog = async (lead) =>
  ((await service.from('lead_activities').select('*').eq('lead_id', lead).eq('kind', 'system').order('id')).data ?? []).filter(
    (r) => r.metadata?.event === 'assignment',
  );
const pairs = (rows) => rows.map((r) => [r.metadata.action, r.metadata.from, r.metadata.to]);

describe('AI talep devri kaydı', () => {
  let o;
  before(async () => {
    if (skip) return;
    o = await makeOrg('as', { owner: 'owner', admin: 'admin', a: 'agent', b: 'agent', v: 'viewer' });
  });

  test('AI-06 ilk atama, devir, kaldırma', async (t) => {
    if (skip) return t.skip(skip);
    const c = await service.from('customers').insert({ organization_id: o.id, full_name: 'Devir 1', phone: phone() }).select('id').single();
    const ins = await o.u.owner.client.from('leads').insert({ organization_id: o.id, customer_id: c.data.id, assigned_to: o.u.a.id }).select('id').single();
    assert.ifError(ins.error);
    const id = ins.data.id;
    assert.ifError((await o.u.admin.client.from('leads').update({ assigned_to: o.u.b.id }).eq('id', id)).error);
    assert.ifError((await o.u.owner.client.from('leads').update({ assigned_to: null }).eq('id', id)).error);
    const log = await assignLog(id);
    assert.deepEqual(pairs(log), [
      ['initial', null, o.u.a.id],
      ['transfer', o.u.a.id, o.u.b.id],
      ['unassign', o.u.b.id, null],
    ]);
    assert.deepEqual(
      log.map((r) => [r.created_by, r.metadata.actor, r.organization_id]),
      [
        [o.u.owner.id, 'user', o.id],
        [o.u.admin.id, 'user', o.id],
        [o.u.owner.id, 'user', o.id],
      ],
    );
    for (const r of log) assert.ok(Math.abs(Date.parse(r.created_at) - Date.now()) < 60_000);
  });

  test('AI-07 aynı kişiye tekrar atama kayıt üretmez', async (t) => {
    if (skip) return t.skip(skip);
    const id = await leadFor(o.id, o.u.a.id);
    const before = (await assignLog(id)).length;
    assert.ifError((await o.u.owner.client.from('leads').update({ assigned_to: o.u.a.id }).eq('id', id)).error);
    assert.ifError((await o.u.owner.client.from('leads').update({ status: 'contacted' }).eq('id', id)).error);
    assert.ifError((await o.u.owner.client.from('leads').update({ assigned_to: o.u.a.id, priority: 'high' }).eq('id', id)).error);
    assert.equal((await assignLog(id)).length, before);
  });

  test('AI-08 ardışık devirler zincirli', async (t) => {
    if (skip) return t.skip(skip);
    const id = await leadFor(o.id, null);
    for (const to of [o.u.a.id, o.u.b.id, o.u.a.id, o.u.b.id])
      assert.ifError((await o.u.owner.client.from('leads').update({ assigned_to: to }).eq('id', id)).error);
    const log = await assignLog(id);
    assert.equal(log.length, 4);
    for (let i = 1; i < log.length; i++) assert.equal(log[i].metadata.from, log[i - 1].metadata.to, 'zincir kopuk');
    assert.equal(log.at(-1).metadata.to, o.u.b.id);
  });

  test('AI-09 eşzamanlı devirler', async (t) => {
    if (skip) return t.skip(skip);
    const id = await leadFor(o.id, null);
    const targets = [o.u.a.id, o.u.b.id, o.u.admin.id, o.u.a.id, o.u.b.id, o.u.owner.id];
    const res = await Promise.all(targets.map((to, i) => (i % 2 ? o.u.owner : o.u.admin).client.from('leads').update({ assigned_to: to }).eq('id', id)));
    for (const r of res) assert.ifError(r.error);
    const log = await assignLog(id);
    for (let i = 1; i < log.length; i++) assert.equal(log[i].metadata.from, log[i - 1].metadata.to, 'eşzamanlı devirde zincir kopuk');
    const final = (await service.from('leads').select('assigned_to').eq('id', id).single()).data.assigned_to;
    assert.equal(log.at(-1).metadata.to, final, 'son kayıt son durumla aynı olmalı');
    assert.equal(log[0].metadata.from, null);
    // Koşullu güncelleme (ekranın gördüğü sorumlu = final): ikisi aynı anda; yalnız biri uygulanır, diğeri hiçbir şeyi ezmez
    const cas = await Promise.all(
      // İki hedef de son sorumludan FARKLI (aynı kişiye "atama" değişiklik değildir ve iki istek de geçer)
      [o.u.a.id, o.u.b.id, o.u.admin.id, o.u.owner.id]
        .filter((x) => x !== final)
        .slice(0, 2)
        .map((to) => o.u.owner.client.from('leads').update({ assigned_to: to }).eq('id', id).eq('assigned_to', final).select('id')),
    );
    assert.equal(cas.filter((r) => (r.data ?? []).length === 1).length, 1, 'koşullu güncellemede yalnız biri kazanmalı');
    assert.equal((await assignLog(id)).length, log.length + 1);
  });

  test('AI-10 yetkisiz ve ofisler arası devir', async (t) => {
    if (skip) return t.skip(skip);
    const own = await makeOrg('own', { owner: 'owner', a: 'agent', b: 'agent', v: 'viewer' }, 'profesyonel', 'own');
    const id = await leadFor(own.id, own.u.a.id);
    const n0 = (await assignLog(id)).length;
    const byAgent = await own.u.a.client.from('leads').update({ assigned_to: own.u.b.id }).eq('id', id).select('id');
    assert.ok(byAgent.error || byAgent.data.length === 0, 'kapsamı own olan danışman talebi devredebildi');
    const byViewer = await own.u.v.client.from('leads').update({ assigned_to: own.u.b.id }).eq('id', id).select('id');
    assert.ok(byViewer.error || byViewer.data.length === 0, 'izleyici talebi devredebildi');
    // Başka ofisin sahibi
    const cross = await o.u.owner.client.from('leads').update({ assigned_to: o.u.a.id }).eq('id', id).select('id');
    assert.ok(cross.error || cross.data.length === 0, 'başka ofisin talebi devredilebildi');
    // Kendi talebini başka ofisin üyesine atamak
    const mine = await leadFor(o.id, o.u.a.id);
    const foreign = await o.u.owner.client.from('leads').update({ assigned_to: own.u.b.id }).eq('id', mine).select('id');
    assert.ok(foreign.error, 'başka ofisin üyesine atanabildi');
    assert.equal((await service.from('leads').select('assigned_to').eq('id', id).single()).data.assigned_to, own.u.a.id);
    assert.equal((await assignLog(id)).length, n0);
    assert.deepEqual(pairs(await assignLog(mine)), [['initial', null, o.u.a.id]]);
  });

  test('AI-11 bütün sorumlu değiştirme yolları', async (t) => {
    if (skip) return t.skip(skip);
    const pool = await makeOrg('pool', { owner: 'owner', a: 'agent', b: 'agent' }, 'profesyonel', 'own_pool');
    // (1) web formu: atamasız talep → kayıt yok, kimseye atfedilmez
    const form = await service.rpc('submit_lead', {
      p_org: pool.id,
      p_full_name: 'Form Deneme',
      p_phone: phone(),
      p_email: null,
      p_message: 'Form talebi',
      p_property_id: null,
      p_source: 'contact_form',
      p_intent: null,
      p_details: {},
      p_appointment_at: null,
      p_kvkk_consent: true,
      p_ip_hash: `ai-${RUN}`,
      p_user_agent: 'test',
    });
    assert.ifError(form.error);
    const formLead = (await service.from('leads').select('id').eq('organization_id', pool.id).order('created_at', { ascending: false }).limit(1).single()).data
      .id;
    assert.equal((await assignLog(formLead)).length, 0, 'web formu sahte atama kaydı üretti');
    // (2) havuzdan alma (crm_claim_lead)
    assert.ifError((await pool.u.a.client.rpc('crm_claim_lead', { p_lead: formLead })).error);
    assert.deepEqual(
      (await assignLog(formLead)).map((r) => [r.metadata.action, r.metadata.to, r.created_by]),
      [['initial', pool.u.a.id, pool.u.a.id]],
    );
    // (3) crm_transfer_ownership (danışman çıkarma / toplu devir)
    assert.ifError(
      (await pool.u.owner.client.rpc('crm_transfer_ownership', { p_org: pool.id, p_from: pool.u.a.id, p_to: pool.u.b.id, p_include_closed: true })).error,
    );
    assert.deepEqual(pairs(await assignLog(formLead)).at(-1), ['transfer', pool.u.a.id, pool.u.b.id]);
    assert.equal((await assignLog(formLead)).at(-1).created_by, pool.u.owner.id);
    // (4) müşteri sorumlusu değişince açık talepler (admin-customers.ts ile aynı sorgu)
    const cust = (await service.from('leads').select('customer_id').eq('id', formLead).single()).data.customer_id;
    assert.ifError(
      (
        await pool.u.owner.client
          .from('leads')
          .update({ assigned_to: pool.u.a.id })
          .eq('customer_id', cust)
          .eq('assigned_to', pool.u.b.id)
          .is('deleted_at', null)
      ).error,
    );
    assert.deepEqual(pairs(await assignLog(formLead)).at(-1), ['transfer', pool.u.b.id, pool.u.a.id]);
    // (5) kullanıcısız sunucu işlemi: 'system', created_by boş
    assert.ifError((await service.from('leads').update({ assigned_to: pool.u.b.id }).eq('id', formLead)).error);
    const last = (await assignLog(formLead)).at(-1);
    assert.deepEqual([last.metadata.actor, last.created_by, last.metadata.to], ['system', null, pool.u.b.id]);
    // (6) panelden yeni talep atamasız → kayıt yok
    const c = await service.from('customers').insert({ organization_id: pool.id, full_name: 'Atamasız', phone: phone() }).select('id').single();
    const un = await pool.u.owner.client.from('leads').insert({ organization_id: pool.id, customer_id: c.data.id }).select('id').single();
    assert.ifError(un.error);
    assert.equal((await assignLog(un.data.id)).length, 0);
  });

  test('AI-12 eski sorumlu ve çıkarılan üye erişemez', async (t) => {
    if (skip) return t.skip(skip);
    const own = await makeOrg('own2', { owner: 'owner', a: 'agent', b: 'agent' }, 'profesyonel', 'own');
    const id = await leadFor(own.id, own.u.a.id);
    assert.equal((await own.u.a.client.from('leads').select('id').eq('id', id)).data.length, 1);
    assert.ifError((await own.u.owner.client.from('leads').update({ assigned_to: own.u.b.id }).eq('id', id)).error);
    // Müşteri de devredilmeli (P2-A kuralı: eski danışman müşteri üzerinden erişemez)
    const cust = (await service.from('leads').select('customer_id').eq('id', id).single()).data.customer_id;
    assert.ifError((await service.from('customers').update({ assigned_to: own.u.b.id }).eq('id', cust)).error);
    assert.equal((await own.u.a.client.from('leads').select('id').eq('id', id)).data.length, 0, 'eski sorumlu talebi görüyor');
    assert.equal((await own.u.a.client.from('lead_activities').select('id').eq('lead_id', id)).data.length, 0, 'eski sorumlu etkinlikleri görüyor');
    assert.ok((await own.u.b.client.from('lead_activities').select('id').eq('lead_id', id)).data.length >= 1);
    // Üyelik kapatılınca b de okuyamaz; kayıtlar silinmez
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', own.id).eq('user_id', own.u.b.id)).error);
    assert.equal((await own.u.b.client.from('lead_activities').select('id').eq('lead_id', id)).data.length, 0);
    assert.equal((await assignLog(id)).length, 2);
  });

  test('AI-13 kısıtlı abonelik, anonimleştirme ve birleştirme', async (t) => {
    if (skip) return t.skip(skip);
    const r = await makeOrg('rs', { owner: 'owner', a: 'agent', b: 'agent' });
    const id = await leadFor(r.id, r.u.a.id);
    const prev = (await service.from('platform_settings').select('enforce_subscription_policy, restricted_edit_lock').eq('id', true).single()).data;
    try {
      await service.from('platform_settings').update({ enforce_subscription_policy: true, restricted_edit_lock: true }).eq('id', true);
      await service
        .from('subscriptions')
        .update({ status: 'past_due', current_period_end: new Date(Date.now() - 40 * 86_400_000).toISOString() })
        .eq('organization_id', r.id);
      const tr = await r.u.owner.client.from('leads').update({ assigned_to: r.u.b.id }).eq('id', id).select('id');
      if (!tr.error && tr.data.length === 1) assert.deepEqual(pairs(await assignLog(id)).at(-1), ['transfer', r.u.a.id, r.u.b.id]);
      else assert.equal((await assignLog(id)).length, 1, 'devir reddedildiyse kayıt da oluşmamalı');
    } finally {
      await service.from('platform_settings').update(prev).eq('id', true);
      await service.from('subscriptions').update({ status: 'active', current_period_end: null }).eq('organization_id', r.id);
    }
    const n1 = (await assignLog(id)).length;
    // Birleştirme: talep hedef müşteriye taşınır, devir kayıtları korunur
    const keep = await service.from('customers').insert({ organization_id: r.id, full_name: 'Hedef', phone: phone() }).select('id').single();
    const cust = (await service.from('leads').select('customer_id').eq('id', id).single()).data.customer_id;
    const m = await r.u.owner.client.rpc('crm_merge_customers', { p_keep: keep.data.id, p_merge: cust });
    assert.ifError(m.error);
    assert.equal((await assignLog(id)).length, n1);
    for (const row of await assignLog(id)) assert.deepEqual(Object.keys(row.metadata).sort(), ['action', 'actor', 'event', 'from', 'to']);
    // Anonimleştirme (P2-A kuralı, değiştirilmez): talebin bütün etkinliklerinin üst verisi temizlenir → devir geçmişi
    // "bilinmiyor" olur; satırlar silinmez, sahip (created_by) ve zaman kalır. Analitik bu talepler için kapanıştaki
    // sorumluyu hesaplamaz.
    const sys0 = (await service.from('lead_activities').select('id').eq('lead_id', id).eq('kind', 'system')).data.length;
    assert.ifError((await r.u.owner.client.rpc('crm_anonymize_customer', { p_customer: keep.data.id })).error);
    const sys = (await service.from('lead_activities').select('metadata, created_by').eq('lead_id', id).eq('kind', 'system')).data;
    assert.equal(sys.length, sys0);
    assert.ok(sys.every((x) => JSON.stringify(x.metadata) === '{}'));
    assert.equal((await assignLog(id)).length, 0);
  });
});
