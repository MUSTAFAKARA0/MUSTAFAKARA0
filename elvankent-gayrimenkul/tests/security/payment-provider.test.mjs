/**
 * P6-1 · PP: ödeme sağlayıcısı çekirdeği (supabase/pending/20270531000001_payment_provider.sql). Gerçek (yerel) Supabase'e
 * karşı; kendi geçici kurumlarını (pptest-*), kullanıcılarını ve plan eşlemelerini oluşturur, sonunda SİLER. Çevrimiçi ödeme
 * kilidini yalnız PP-04'te kısa süre açar ve eski değerine döndürür. Gerçek sağlayıcıya bağlantı YOKTUR.
 *
 *   PP-01  fatura profili kiracı yalıtımı: A sahibi B'nin profilini okuyamaz / yazamaz; kurum kimliği değiştirilemez;
 *          değiştiren sunucuda yazılır; denetim kaydında alan ADLARI var, değerler yok
 *   PP-02  billing.manage olmayan (yönetici, danışman) ve anon fatura profiline erişemez; süper yönetici erişir
 *   PP-03  plan eşlemesi kiracıya ve anon'a kapalı; yalnız süper yönetici yazar
 *   PP-04  çevrimiçi ödeme kilidi: ofis sahibi ve service_role değiştiremez; süper yönetici değiştirir ve denetime düşer
 *   PP-05  platform_apply_payment_event yalnız service_role (payment_refund öncesinde aal2 süper yönetici de); kurum yalnız bizim eşlememizden bulunur
 *          (bilinmeyen referans satır yazmaz; kurum uyuşmazlığı reddedilir; sağlayıcı olayında referans zorunlu)
 *   PP-06  veritabanı = durum makinesi (src/modules/billing/state.ts): 5 olay × 5 durum
 *   PP-07  sırasız olay: eski başarısızlık past_due yapmaz; abonelik iptali dönem sonunda; iade yalnız kayıt; aşama doğru
 *   PP-08  tekrar ve eşzamanlı olay: tek uygulama; tür-durum tutarlılık kuralı; L'nin eski fonksiyonu değişmeden çalışır
 *   PP-12  (B-1) olay uygulama yalnız service_role ve (payment_refund öncesinde) aal2 süper yönetici: MFA bayrağı kapalıyken bile aal1 süper yönetici
 *          reddedilir (bayrak yalnız geri alınan işlem içinde kapatılır)
 *   PP-13  (B-1 sınıfı) PP tablolarının süper yönetici dalı aal2 ister: MFA bayrağı kapalıyken aal1 süper yönetici fatura
 *          profili, plan eşlemesi ve eşleşmeyen olayları okuyamaz, plan eşlemesine / fatura profiline yazamaz; aal2 yapabilir;
 *          billing.manage (ofis sahibi) aal1 oturumla kendi profiline erişmeye devam eder
 *
 * PP uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { transition } from '../../src/modules/billing/state.ts';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; ödeme testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const STARTED = new Date().toISOString();
const PASSWORD = `Pp-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
const planRefs = [];
let prevFlag = false;
let n = 0;
let superAdmin;

async function makeUser(label) {
  const email = `pp-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

/** Kurum + abonelik (+ isteğe bağlı sağlayıcı referansı) + sahip */
async function makeOrg(label, sub = { status: 'active', renewal_at: at(30) }, { withOwner = true } = {}) {
  const org = await service.from('organizations').insert({ slug: `pptest-${RUN}-${label}`, name: `Ödeme ${label}`, reference_prefix: await freePrefix(service, 'P'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Ödeme ${label}` })).error);
  let subId = null;
  if (sub) {
    const s = await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'kurumsal', ...sub }).select('id').single();
    assert.ifError(s.error);
    subId = s.data.id;
  }
  let owner = null;
  if (withOwner) {
    owner = await makeUser(`${label}-owner`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  }
  return { id: org.data.id, subId, owner };
}

async function addMember(org, role, label) {
  const u = await makeUser(label);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.id, user_id: u.id, role, status: 'active' })).error);
  return u;
}

const profile = (org, extra = {}) => ({ organization_id: org, legal_name: 'Örnek Emlak Ltd. Şti.', tax_kind: 'vkn', tax_number: '1234567890', tax_office: 'Kadıköy', city: 'İstanbul', district: 'Kadıköy', address_line: 'Örnek Mah. Test Sk. No 1', billing_email: `fatura-${RUN}@example.test`, ...extra });
const apply = (client, args) => client.rpc('platform_apply_payment_event', args);
let serverOnly = false;
/** aal2 süper yönetici oturumu: IK öncesi olayı işler; IK sonrası reddedilir ve satır yazılmaz */
const superApply = async (args) => {
  const r = await apply(superAdmin.client, args);
  if (!serverOnly) return assert.equal(r.data, 'recorded');
  assert.equal(r.error?.code, '42501');
  assert.deepEqual((await service.from('subscription_payment_events').select('id').eq('provider_event_id', args.p_event_id)).data, []);
};
const ev = (ref, id, kind, extra = {}) => ({ p_provider: 'fake', p_event_id: `${RUN}-${id}`, p_kind: kind, p_occurred_at: at(-1), p_subscription_ref: ref, ...(kind === 'payment_succeeded' ? { p_period_end: at(40) } : {}), ...extra });
const subRow = async (id) => {
  const r = await service.from('subscriptions').select('status, renewal_at, cancelled_at').eq('id', id).single();
  assert.ifError(r.error);
  return r.data;
};
const ms = (v) => (v ? new Date(v).getTime() : null);
const dbUrl = process.env.DB_URL;
/** psql betiği (yerel; tek işlem). Dönen: { status, out } */
const psql = (sql) => {
  const r = spawnSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const flagValue = async () => (await service.from('platform_settings').select('accept_online_payments').eq('id', true).single()).data.accept_online_payments;

before(async () => {
  if (skip) return;
  const probe = await service.from('org_billing_profiles').select('organization_id').limit(1);
  if (probe.error && /schema cache|PGRST20[0-9]|does not exist/i.test(`${probe.error.code} ${probe.error.message}`)) {
    if (process.env.CI) throw new Error('CI: P6-1 bekleyen migration (PP) uygulanmamış');
    skip = 'P6-1 bekleyen migration (PP) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prevFlag = await flagValue();
  // IK (payment_refund) uygulanmışsa olay fonksiyonu süper yönetici oturumuna da kapalıdır (seçimsiz dönem yazılmasın); yalnız sunucu anahtarı çağırır
  const refund = await service.from('subscription_extension_refunds').select('id').limit(1);
  if (refund.error && !/schema cache|PGRST20[0-9]|does not exist/i.test(`${refund.error.code} ${refund.error.message}`)) throw refund.error;
  serverOnly = !refund.error;
  if (!serverOnly && process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
  superAdmin = await makeUser('platform');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', superAdmin.id)).error);
  await elevateToAal2(superAdmin.client, `pp-${RUN}`);
});

after(async () => {
  if (missing || skip) return;
  if ((await flagValue()) !== prevFlag) {
    // Kilidi yalnız süper yönetici ya da veritabanı sahibi değiştirebilir
    await superAdmin.client.from('platform_settings').update({ accept_online_payments: prevFlag }).eq('id', true);
  }
  for (const r of planRefs) await service.from('plan_provider_refs').delete().eq('provider', r.provider).eq('provider_plan_ref', r.ref);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  await service.from('payment_unmatched_events').delete().like('provider_event_id', `${RUN}-%`);
  await service.from('audit_logs').delete().is('organization_id', null).in('action', ['subscription.payment_unmatched', 'platform.online_payments']).gte('created_at', STARTED);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('PP ödeme sağlayıcısı çekirdeği', () => {
  test('PP-01 fatura profili: kiracı yalıtımı, kurum kimliği sabit, değiştiren sunucuda, denetimde değer yok', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('billa');
    const b = await makeOrg('billb');
    // A sahibi kendi profilini yazar ve okur; updated_by istemciden verilse de sunucu yazar
    assert.ifError((await a.owner.client.from('org_billing_profiles').insert(profile(a.id))).error);
    const own = await a.owner.client.from('org_billing_profiles').select('organization_id, updated_by, tax_number').eq('organization_id', a.id).single();
    assert.ifError(own.error);
    assert.equal(own.data.updated_by, a.owner.id);
    assert.ok((await a.owner.client.from('org_billing_profiles').update({ updated_by: b.owner.id }).eq('organization_id', a.id)).error, 'updated_by istemciden yazıldı');
    // B'nin profili: A sahibi oluşturamaz, okuyamaz, güncelleyemez, silemez
    assert.ok((await a.owner.client.from('org_billing_profiles').insert(profile(b.id))).error, 'başka kuruma profil yazıldı');
    assert.ifError((await b.owner.client.from('org_billing_profiles').insert(profile(b.id, { tax_kind: 'tckn', tax_number: '10000000146' }))).error);
    assert.equal(((await a.owner.client.from('org_billing_profiles').select('organization_id').eq('organization_id', b.id)).data ?? []).length, 0);
    const upd = await a.owner.client.from('org_billing_profiles').update({ legal_name: 'Ele geçirildi' }).eq('organization_id', b.id).select('organization_id');
    assert.equal((upd.data ?? []).length, 0);
    const del = await a.owner.client.from('org_billing_profiles').delete().eq('organization_id', b.id).select('organization_id');
    assert.equal((del.data ?? []).length, 0);
    assert.equal((await service.from('org_billing_profiles').select('legal_name').eq('organization_id', b.id).single()).data.legal_name, 'Örnek Emlak Ltd. Şti.');
    // Kurum kimliği güncellenemez (sütun yetkisi yok)
    assert.ok((await a.owner.client.from('org_billing_profiles').update({ organization_id: b.id }).eq('organization_id', a.id)).error, 'kurum kimliği değişti');
    // Biçim denetimi: VKN 10, TCKN 11 hane (0 ile başlamaz); kart vb. alan yok
    assert.ok((await a.owner.client.from('org_billing_profiles').update({ tax_number: '123' }).eq('organization_id', a.id)).error);
    assert.ok((await a.owner.client.from('org_billing_profiles').update({ tax_kind: 'tckn', tax_number: '01234567890' }).eq('organization_id', a.id)).error);
    assert.ifError((await a.owner.client.from('org_billing_profiles').update({ tax_office: 'Üsküdar' }).eq('organization_id', a.id)).error);
    // Denetim: alan adları var, değer yok
    const logs = (await service.from('audit_logs').select('action, metadata').eq('organization_id', a.id).like('action', 'billing_profile.%')).data;
    assert.deepEqual(logs.map((l) => l.action).sort(), ['billing_profile.created', 'billing_profile.updated']);
    const updated = logs.find((l) => l.action === 'billing_profile.updated');
    assert.deepEqual(updated.metadata, { fields: ['tax_office'] });
    assert.doesNotMatch(JSON.stringify(logs), /1234567890|Üsküdar|Kadıköy|fatura-/);
  });

  test('PP-02 billing.manage olmayan ve anon erişemez; süper yönetici erişir', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('billrole');
    assert.ifError((await a.owner.client.from('org_billing_profiles').insert(profile(a.id))).error);
    for (const role of ['admin', 'agent', 'editor', 'viewer']) {
      const m = await addMember(a, role, `bill-${role}`);
      assert.equal(((await m.client.from('org_billing_profiles').select('organization_id').eq('organization_id', a.id)).data ?? []).length, 0, `${role} okudu`);
      const upd = await m.client.from('org_billing_profiles').update({ legal_name: 'Yetkisiz' }).eq('organization_id', a.id).select('organization_id');
      assert.equal((upd.data ?? []).length, 0, `${role} güncelledi`);
    }
    const anonRead = await anon.from('org_billing_profiles').select('organization_id');
    assert.ok(anonRead.error || (anonRead.data ?? []).length === 0, 'anon okudu');
    assert.ok((await anon.from('org_billing_profiles').insert(profile(a.id))).error, 'anon yazdı');
    const sa = await superAdmin.client.from('org_billing_profiles').select('organization_id').eq('organization_id', a.id);
    assert.ifError(sa.error);
    assert.equal(sa.data.length, 1);
  });

  test('PP-03 plan eşlemesi yalnız süper yönetici', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('planref');
    const ref = { plan_id: 'kurumsal', provider: 'fake', billing_period: 'yearly', provider_plan_ref: `pp-${RUN}-plan` };
    assert.ok((await a.owner.client.from('plan_provider_refs').insert(ref)).error, 'ofis sahibi plan eşlemesi yazdı');
    assert.ok((await anon.from('plan_provider_refs').insert(ref)).error, 'anon plan eşlemesi yazdı');
    const ins = await superAdmin.client.from('plan_provider_refs').insert(ref).select('provider_plan_ref').single();
    assert.ifError(ins.error);
    planRefs.push({ provider: 'fake', ref: ref.provider_plan_ref });
    assert.equal(((await a.owner.client.from('plan_provider_refs').select('plan_id')).data ?? []).length, 0, 'ofis sahibi plan eşlemesi okudu');
    const anonRead = await anon.from('plan_provider_refs').select('plan_id');
    assert.ok(anonRead.error || (anonRead.data ?? []).length === 0);
    assert.ok((await superAdmin.client.from('plan_provider_refs').insert({ ...ref, provider: 'manual', provider_plan_ref: `pp-${RUN}-m` })).error, 'manual için eşleme yazıldı');
  });

  test('PP-04 çevrimiçi ödeme kilidi: yalnız süper yönetici değiştirir; denetime düşer; varsayılan kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('flag');
    assert.equal(prevFlag, false, 'yerel veritabanında kilit açık bırakılmış');
    const own = await a.owner.client.from('platform_settings').update({ accept_online_payments: true }).eq('id', true).select('id');
    assert.equal((own.data ?? []).length, 0, 'ofis sahibi kilidi açtı');
    const svc = await service.from('platform_settings').update({ accept_online_payments: true }).eq('id', true);
    assert.ok(svc.error && /online_payments_flag_forbidden/.test(svc.error.message), `service_role kilidi açtı: ${JSON.stringify(svc.error)}`);
    assert.equal(await flagValue(), false);
    // Diğer ayar sütunları service_role ile değişebilir (kilit yalnız bu sütun için)
    assert.ifError((await service.from('platform_settings').update({ tagline: (await service.from('platform_settings').select('tagline').eq('id', true).single()).data.tagline }).eq('id', true)).error);
    try {
      const on = await superAdmin.client.from('platform_settings').update({ accept_online_payments: true }).eq('id', true).select('accept_online_payments');
      assert.ifError(on.error);
      assert.equal(on.data[0].accept_online_payments, true);
    } finally {
      assert.ifError((await superAdmin.client.from('platform_settings').update({ accept_online_payments: false }).eq('id', true)).error);
    }
    assert.equal(await flagValue(), false);
    const logs = (await service.from('audit_logs').select('metadata, actor_id').eq('action', 'platform.online_payments').gte('created_at', STARTED).order('id')).data;
    assert.deepEqual(logs.slice(-2).map((l) => [l.metadata.from, l.metadata.to, l.actor_id]), [[false, true, superAdmin.id], [true, false, superAdmin.id]]);
  });

  test('PP-05 olay uygulama yetkisi ve kurum eşlemesi', async (t) => {
    if (skip) return t.skip(skip);
    const ref = `pp-${RUN}-auth`;
    const a = await makeOrg('applyauth', { status: 'active', renewal_at: at(10), billing_provider: 'fake', provider_subscription_ref: ref });
    const b = await makeOrg('applyb');
    // anon ve ofis sahibi çağıramaz
    const before = await subRow(a.subId);
    assert.ok((await apply(anon, ev(ref, 'anon', 'payment_succeeded'))).error, 'anon olay uyguladı');
    const own = await apply(a.owner.client, ev(ref, 'own', 'payment_succeeded'));
    assert.equal(own.error?.code, '42501', 'ofis sahibi kendi aboneliğini uzattı');
    assert.deepEqual(await subRow(a.subId), before);
    assert.equal(((await service.from('subscription_payment_events').select('id').in('provider_event_id', [`${RUN}-anon`, `${RUN}-own`])).data ?? []).length, 0);
    // service_role çağırır; süper yönetici yalnız IK öncesinde
    assert.equal((await apply(service, ev(ref, 'svc', 'payment_pending'))).data, 'recorded');
    await superApply(ev(ref, 'sa', 'payment_pending'));
    // Kurum gövdeden değil eşlemeden: başka kurum kimliği verilirse red; bilinmeyen referans satır yazmaz
    const mismatch = await apply(service, ev(ref, 'mm', 'payment_pending', { p_org: b.id }));
    assert.ok(mismatch.error && /org_mismatch/.test(mismatch.error.message));
    assert.equal((await apply(service, ev(`pp-${RUN}-yok`, 'unk', 'payment_succeeded'))).data, 'unknown_subscription');
    assert.equal(((await service.from('subscription_payment_events').select('id').eq('provider_event_id', `${RUN}-unk`)).data ?? []).length, 0);
    // Aynı referans başka sağlayıcı adıyla eşleşmez
    assert.equal((await apply(service, { ...ev(ref, 'oth', 'payment_pending'), p_provider: 'other' })).data, 'unknown_subscription');
    // Sağlayıcı olayında referans zorunlu (yalnız kurum kimliğiyle olmaz); manual olay kurum kimliğiyle
    const noRef = await apply(service, { p_provider: 'fake', p_event_id: `${RUN}-noref`, p_kind: 'payment_pending', p_occurred_at: at(-1), p_org: b.id });
    assert.ok(noRef.error && /subscription_ref_required/.test(noRef.error.message));
    const elle = { p_provider: 'manual', p_event_id: `${RUN}-man`, p_kind: 'payment_pending', p_occurred_at: at(-1), p_org: b.id };
    await superApply(elle);
    assert.equal((await apply(service, { ...elle, p_event_id: `${RUN}-man2` })).data, 'recorded');
    // Geçersiz girdi: gelecekte olay, eksik dönem sonu, bozuk özet
    for (const bad of [{ p_occurred_at: at(1) }, { p_period_end: null }, { p_payload_sha256: 'abc' }]) {
      assert.ok((await apply(service, { ...ev(ref, `bad-${Object.keys(bad)[0]}`, 'payment_succeeded'), ...bad })).error, JSON.stringify(bad));
    }
    // Manual satırda sağlayıcı referansı tutulamaz; (sağlayıcı, ref) tekil
    assert.ok((await service.from('subscriptions').update({ provider_subscription_ref: 'x' }).eq('id', (await service.from('subscriptions').select('id').eq('organization_id', b.id).single()).data.id)).error);
    const dupRef = await makeOrg('dupref', null, { withOwner: false });
    assert.ok((await service.from('subscriptions').insert({ organization_id: dupRef.id, plan_id: 'kurumsal', status: 'active', billing_provider: 'fake', provider_subscription_ref: ref })).error, 'aynı sağlayıcı referansı ikinci kez');
  });

  test('PP-06 veritabanı = durum makinesi (5 olay × 5 durum)', async (t) => {
    if (skip) return t.skip(skip);
    const kinds = ['payment_succeeded', 'payment_failed', 'payment_pending', 'subscription_cancelled', 'refund'];
    const statuses = ['trialing', 'active', 'past_due', 'cancelled', 'expired'];
    let i = 0;
    for (const kind of kinds) {
      for (const status of statuses) {
        i += 1;
        const ref = `pp-${RUN}-m${i}`;
        const renewal = at(10);
        const org = await makeOrg(`m${i}`, { status, renewal_at: renewal, trial_ends_at: status === 'trialing' ? at(5) : null, billing_provider: 'fake', provider_subscription_ref: ref }, { withOwner: false });
        // Önceki başarılı ödeme (20 gün önce)
        assert.ifError((await service.from('subscription_payment_events').insert({ organization_id: org.id, subscription_id: org.subId, provider: 'fake', provider_event_id: `${RUN}-m${i}-prev`, status: 'succeeded', kind: 'payment_succeeded', occurred_at: at(-20) })).error);
        const args = ev(ref, `m${i}`, kind);
        const now = new Date();
        const expected = transition(
          { status, renewalAt: new Date(renewal), cancelledAt: null, lastSucceededAt: new Date(at(-20)), lastFailedAt: null },
          { kind, occurredAt: new Date(args.p_occurred_at), periodEnd: args.p_period_end ? new Date(args.p_period_end) : null },
          now,
        );
        const r = await apply(service, args);
        assert.ifError(r.error);
        assert.equal(r.data, expected.result, `${kind} × ${status}`);
        const row = await subRow(org.subId);
        const want = expected.next ?? { status, renewalAt: new Date(renewal), cancelledAt: null };
        assert.deepEqual([row.status, ms(row.renewal_at), ms(row.cancelled_at)], [want.status, ms(want.renewalAt), ms(want.cancelledAt)], `${kind} × ${status}: abonelik`);
        const applied = (await service.from('subscription_payment_events').select('applied, kind, occurred_at').eq('provider_event_id', `${RUN}-m${i}`).single()).data;
        assert.equal(applied.applied, ['applied', 'past_due', 'cancel_scheduled'].includes(expected.result));
        assert.equal(applied.kind, kind);
      }
    }
  });

  test('PP-07 sırasız olay, dönem sonunda iptal, iade', async (t) => {
    if (skip) return t.skip(skip);
    const ref = `pp-${RUN}-order`;
    const org = await makeOrg('order', { status: 'active', renewal_at: at(-1), billing_provider: 'fake', provider_subscription_ref: ref });
    // 3 gün önce başarılı ödeme: dönem 30 gün uzar
    assert.equal((await apply(service, ev(ref, 'o1', 'payment_succeeded', { p_occurred_at: at(-3), p_period_end: at(30) }))).data, 'applied');
    // Sırasız gelen ESKİ başarısızlık (4 gün önce): past_due YAPMAZ
    assert.equal((await apply(service, ev(ref, 'o2', 'payment_failed', { p_occurred_at: at(-4) }))).data, 'stale');
    assert.equal((await subRow(org.subId)).status, 'active');
    // Yeni başarısızlık: past_due; haklar dönem sonuna kadar tam
    assert.equal((await apply(service, ev(ref, 'o3', 'payment_failed', { p_occurred_at: at(-1) }))).data, 'past_due');
    let e = (await service.rpc('org_entitlement_core', { p_org: org.id })).data[0];
    assert.deepEqual([e.phase, e.reason], ['full', 'past_due']);
    // Geç gelen ESKİ başarı (5 gün önce, daha ileri dönem): dönem uzar ama daha yeni başarısızlık nedeniyle past_due sürer
    const end4 = at(35);
    assert.equal((await apply(service, ev(ref, 'o4', 'payment_succeeded', { p_occurred_at: at(-5), p_period_end: end4 }))).data, 'applied');
    const s4 = await subRow(org.subId);
    assert.deepEqual([s4.status, ms(s4.renewal_at)], ['past_due', ms(end4)]);
    // Abonelik iptali: cancelled_at = olay zamanı, durum değişmez, dönem sonuna kadar tam hak
    const cancelAt = at(-0.5);
    assert.equal((await apply(service, ev(ref, 'o5', 'subscription_cancelled', { p_occurred_at: cancelAt }))).data, 'cancel_scheduled');
    const s = await subRow(org.subId);
    assert.deepEqual([s.status, ms(s.cancelled_at)], ['past_due', ms(cancelAt)]);
    e = (await service.rpc('org_entitlement_core', { p_org: org.id })).data[0];
    assert.equal(e.phase, 'full');
    // İade: yalnız kayıt
    const before = await subRow(org.subId);
    assert.equal((await apply(service, ev(ref, 'o6', 'refund', { p_amount: 100, p_currency: 'TRY' }))).data, 'recorded');
    assert.deepEqual(await subRow(org.subId), before);
    const refund = (await service.from('subscription_payment_events').select('status, kind, applied').eq('provider_event_id', `${RUN}-o6`).single()).data;
    assert.deepEqual(refund, { status: 'cancelled', kind: 'refund', applied: false });
  });

  test('PP-08 tekrar ve eşzamanlı olay; tür-durum kuralı; L fonksiyonu değişmeden çalışır', async (t) => {
    if (skip) return t.skip(skip);
    const ref = `pp-${RUN}-dup`;
    const org = await makeOrg('dup', { status: 'active', renewal_at: at(-1), billing_provider: 'fake', provider_subscription_ref: ref });
    const sha = 'a'.repeat(64);
    const first = await apply(service, ev(ref, 'd1', 'payment_succeeded', { p_period_end: at(30), p_payload_sha256: sha }));
    assert.equal(first.data, 'applied');
    // Aynı olay tekrar (farklı dönem sonuyla bile): değişiklik yok
    assert.equal((await apply(service, ev(ref, 'd1', 'payment_succeeded', { p_period_end: at(90) }))).data, 'duplicate');
    assert.equal(ms((await subRow(org.subId)).renewal_at), ms((await service.from('subscription_payment_events').select('period_end').eq('provider_event_id', `${RUN}-d1`).single()).data.period_end));
    assert.equal((await service.from('subscription_payment_events').select('payload_sha256').eq('provider_event_id', `${RUN}-d1`).single()).data.payload_sha256, sha);
    // Eşzamanlı aynı olay: tam bir kez
    const conc = await Promise.all([1, 2, 3, 4].map(() => apply(service, ev(ref, 'd2', 'payment_succeeded', { p_period_end: at(60) }))));
    assert.deepEqual(conc.map((r) => r.data).sort(), ['applied', 'duplicate', 'duplicate', 'duplicate']);
    // Eşzamanlı farklı olaylar aynı kurumda sırayla işlenir (hepsi kaydedilir)
    const many = await Promise.all([3, 4, 5].map((k) => apply(service, ev(ref, `d${k}`, 'payment_pending'))));
    assert.deepEqual(many.map((r) => r.data), ['recorded', 'recorded', 'recorded']);
    assert.equal(((await service.from('subscription_payment_events').select('id').eq('organization_id', org.id)).data ?? []).length, 5);
    // Tür-durum tutarlılığı ve olay zamanı zorunluluğu (doğrudan yazımda bile)
    assert.ok((await service.from('subscription_payment_events').insert({ organization_id: org.id, provider: 'fake', provider_event_id: `${RUN}-bad1`, status: 'succeeded', kind: 'payment_failed', occurred_at: at(-1) })).error);
    assert.ok((await service.from('subscription_payment_events').insert({ organization_id: org.id, provider: 'fake', provider_event_id: `${RUN}-bad2`, status: 'pending', kind: 'payment_pending' })).error);
    // İstemci olay tablosuna yazamaz
    assert.ok((await org.owner.client.from('subscription_payment_events').insert({ organization_id: org.id, provider: 'fake', provider_event_id: `${RUN}-cli`, status: 'pending' })).error);
    // L'nin eski fonksiyonu değişmeden çalışır (yeni sütunlar boş kalır)
    const legacy = await makeOrg('legacy', { status: 'active', renewal_at: at(-2) }, { withOwner: false });
    assert.equal((await service.rpc('platform_record_payment_event', { p_org: legacy.id, p_provider: 'test', p_event_id: `${RUN}-legacy`, p_status: 'succeeded', p_period_end: at(30) })).data, 'applied');
    const row = (await service.from('subscription_payment_events').select('kind, occurred_at').eq('provider_event_id', `${RUN}-legacy`).single()).data;
    assert.deepEqual(row, { kind: null, occurred_at: null });
    assert.equal((await service.from('subscriptions').select('billing_provider').eq('id', legacy.subId).single()).data.billing_provider, 'manual');
  });
  test('PP-09 (O-2) kilit DELETE+INSERT ve TRUNCATE ile aşılamaz', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl || !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) return t.skip('DB_URL yerel değil / yok');
    const grant = 'grant insert, delete, truncate on public.platform_settings to service_role;';
    // Satırı sil + kilidi açık yeniden ekle (UPDATE tetikleyicisi hiç çalışmaz)
    const del = psql(`begin; ${grant} set local role service_role; delete from public.platform_settings where id; select 'SILINDI'; rollback;`);
    assert.notEqual(del.status, 0, `service_role ayar satırını sildi: ${del.out}`);
    assert.match(del.out, /online_payments_flag_forbidden/);
    const ins2 = psql(`begin; ${grant} delete from public.platform_settings where id; set local role service_role;
      insert into public.platform_settings (id, accept_online_payments) values (true, true); select 'ACILDI'; rollback;`);
    assert.notEqual(ins2.status, 0, `service_role kilidi açık satır ekledi: ${ins2.out}`);
    assert.match(ins2.out, /online_payments_flag_forbidden/);
    const tr = psql(`begin; ${grant} set local role service_role; truncate public.platform_settings; select 'BOSALDI'; rollback;`);
    assert.notEqual(tr.status, 0, `service_role ayar tablosunu boşalttı: ${tr.out}`);
    assert.match(tr.out, /online_payments_flag_forbidden/);
    assert.equal(await flagValue(), false);
  });

  test('PP-10 (O-3) aal1 süper yönetici kilidi açamaz (is_super_admin() true olsa bile)', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl || !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) return t.skip('DB_URL yerel değil / yok');
    const weak = await makeUser('weak-sa');
    assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', weak.id)).error);
    const claims = JSON.stringify({ sub: weak.id, role: 'authenticated', aal: 'aal1' });
    const sql = (aal) => `begin;
      update public.platform_settings set require_platform_admin_mfa = false where id;
      select set_config('request.jwt.claims', '${claims.replace('aal1', aal)}', true);
      set local role authenticated;
      select 'SA=' || public.is_super_admin()::text;
      update public.platform_settings set accept_online_payments = true where id;
      select 'ACILDI=' || accept_online_payments::text from public.platform_settings where id;
      rollback;`;
    const r = psql(sql('aal1'));
    assert.match(r.out, /SA=true/, `ön koşul: MFA zorunluluğu kapalıyken aal1 süper yönetici is_super_admin() = true olmalı: ${r.out}`);
    assert.notEqual(r.status, 0, `aal1 süper yönetici kilidi açtı: ${r.out}`);
    assert.match(r.out, /online_payments_flag_forbidden/);
    // Karşı kontrol: aal2 açabilir (işlem geri alınır)
    const ok = psql(sql('aal2'));
    assert.equal(ok.status, 0, ok.out);
    assert.match(ok.out, /ACILDI=true/);
    assert.equal(await flagValue(), false);
  });

  test('PP-11 (O-1) eşleşmeyen olay kaydı; (D-4) tutar taşması kalıcı ret', async (t) => {
    if (skip) return t.skip(skip);
    const ref = `pp-${RUN}-late`;
    const org = await makeOrg('late', { status: 'active', renewal_at: at(-1) });
    const args = ev(ref, 'late1', 'payment_succeeded', { p_period_end: at(30), p_payload_sha256: 'b'.repeat(64) });
    assert.equal((await apply(service, args)).data, 'unknown_subscription');
    assert.equal((await apply(service, args)).data, 'unknown_subscription');
    const um = await service.from('payment_unmatched_events').select('provider, provider_event_id, kind, occurred_at, payload_sha256, attempts, resolved_at').eq('provider_event_id', `${RUN}-late1`);
    assert.ifError(um.error);
    assert.equal(um.data.length, 1, 'eşleşmeyen olay tekil değil');
    assert.deepEqual([um.data[0].provider, um.data[0].kind, um.data[0].payload_sha256, um.data[0].attempts, um.data[0].resolved_at], ['fake', 'payment_succeeded', 'b'.repeat(64), 2, null]);
    // Yalnız süper yönetici okur; ofis sahibi ve anon okuyamaz / yazamaz
    assert.equal(((await org.owner.client.from('payment_unmatched_events').select('id')).data ?? []).length, 0);
    const anonRead = await anon.from('payment_unmatched_events').select('id');
    assert.ok(anonRead.error || (anonRead.data ?? []).length === 0);
    assert.ok((await org.owner.client.from('payment_unmatched_events').insert({ provider: 'fake', provider_event_id: `${RUN}-x`, kind: 'refund', occurred_at: at(-1) })).error);
    assert.equal(((await superAdmin.client.from('payment_unmatched_events').select('id').eq('provider_event_id', `${RUN}-late1`)).data ?? []).length, 1);
    // Referans bağlanınca sağlayıcının yeniden gönderdiği aynı olay uygulanır, kayıt çözülür
    assert.ifError((await service.from('subscriptions').update({ billing_provider: 'fake', provider_subscription_ref: ref }).eq('id', org.subId)).error);
    assert.equal((await apply(service, args)).data, 'applied');
    const after = (await service.from('payment_unmatched_events').select('resolved_at').eq('provider_event_id', `${RUN}-late1`).single()).data;
    assert.ok(after.resolved_at, 'eşleşmeyen kayıt çözüldü işaretlenmedi');
    // D-4: numeric(12,2) üstü tutar kalıcı ret kodu (invalid_amount), taşma hatası değil
    const big = await apply(service, ev(ref, 'big', 'payment_pending', { p_amount: 1e13 }));
    assert.ok(big.error && /invalid_amount/.test(big.error.message), JSON.stringify(big.error));
    await service.from('payment_unmatched_events').delete().like('provider_event_id', `${RUN}-%`);
  });

  test('PP-12 (B-1) olay uygulama: aal1 süper yönetici (MFA bayrağı kapalıyken) çağıramaz; aal2 süper yönetici yalnız payment_refund öncesinde; service_role çağırır', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl || !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) return t.skip('DB_URL yerel değil / yok');
    const org = await makeOrg('aalapply', { status: 'past_due', renewal_at: at(-2) });
    const weak = await makeUser('weak-apply');
    assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', weak.id)).error);
    const before = await subRow(org.subId);
    // MFA bayrağı yalnız bu işlemin içinde kapatılır ve işlem GERİ ALINIR (başka oturumlar değişikliği hiç görmez)
    const sql = (aal, id) => `begin;
      update public.platform_settings set require_platform_admin_mfa = false where id;
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: weak.id, role: 'authenticated', aal })}', true);
      set local role authenticated;
      select 'SA=' || public.is_super_admin()::text;
      do $t$ begin
        raise notice 'SONUC=%', public.platform_apply_payment_event('manual', '${RUN}-${id}', 'payment_succeeded', now() - interval '1 hour',
          null, '${org.id}'::uuid, now() + interval '40 days');
      exception when insufficient_privilege then raise notice 'RED=% %', sqlstate, sqlerrm;
      end $t$;
      reset role;
      select 'SATIR=' || count(*) from public.subscription_payment_events where provider_event_id = '${RUN}-${id}';
      select 'DURUM=' || status from public.subscriptions where id = '${org.subId}';
      rollback;`;
    const weakRun = psql(sql('aal1', 'aal1'));
    assert.equal(weakRun.status, 0, weakRun.out);
    assert.match(weakRun.out, /SA=true/, `ön koşul: MFA bayrağı kapalıyken aal1 süper yönetici is_super_admin() = true olmalı: ${weakRun.out}`);
    assert.match(weakRun.out, serverOnly ? /RED=42501 permission denied/ : /RED=42501 forbidden/, `aal1 süper yönetici olay uyguladı: ${weakRun.out}`);
    assert.match(weakRun.out, /SATIR=0/, `aal1 çağrısı satır yazdı: ${weakRun.out}`);
    assert.match(weakRun.out, /DURUM=past_due/);
    // Karşı kontrol: aynı kullanıcı aal2 oturumla uygular (işlem geri alınır); IK sonrası o da reddedilir
    const strong = psql(sql('aal2', 'aal2'));
    assert.equal(strong.status, 0, strong.out);
    assert.match(strong.out, serverOnly ? /RED=42501 permission denied/ : /SONUC=applied/, strong.out);
    assert.match(strong.out, serverOnly ? /SATIR=0/ : /SATIR=1/);
    assert.match(strong.out, serverOnly ? /DURUM=past_due/ : /DURUM=active/);
    // Gövdedeki aal2 koşulu yetkiden bağımsız durur: yetki işlemin içinde geri verilse de aal1 reddedilir
    const govde = psql(sql('aal1', 'aal1').replace('begin;', 'begin; grant execute on function public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text) to authenticated;'));
    assert.match(govde.out, /RED=42501 forbidden/, govde.out);
    assert.match(govde.out, /SATIR=0/);
    // Geri alınan işlemler kalıcı iz bırakmadı; bayrak açık
    assert.deepEqual(await subRow(org.subId), before);
    assert.equal(((await service.from('subscription_payment_events').select('id').in('provider_event_id', [`${RUN}-aal1`, `${RUN}-aal2`])).data ?? []).length, 0);
    assert.equal((await service.from('platform_settings').select('require_platform_admin_mfa').eq('id', true).single()).data.require_platform_admin_mfa, true);
    // API yolu: aal2 süper yönetici (gerçek TOTP) ve service_role (webhook yolu) çağırır
    const manual = (id) => ({ p_provider: 'manual', p_event_id: `${RUN}-${id}`, p_kind: 'payment_pending', p_occurred_at: at(-1), p_org: org.id });
    await superApply(manual('api-sa'));
    assert.equal((await apply(service, manual('api-svc'))).data, 'recorded');
    // aal1 API oturumu (bayrak açık): is_super_admin() zaten false → forbidden
    const weakApi = await apply(weak.client, manual('api-weak'));
    assert.ok(weakApi.error && weakApi.error.code === '42501', JSON.stringify(weakApi.error));
  });

  test('PP-13 (B-1 sınıfı) PP tablolarında süper yönetici dalı aal2 ister (MFA bayrağı kapalıyken aal1 reddedilir)', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl || !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) return t.skip('DB_URL yerel değil / yok');
    const org = await makeOrg('aalrls');
    const weak = await makeUser('weak-rls');
    assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', weak.id)).error);
    const pref = `pp-${RUN}-rls`;
    // Veri ve bayrak değişikliği yalnız bu işlemin içinde; işlem GERİ ALINIR
    const sql = (sub, aal) => `begin;
      update public.platform_settings set require_platform_admin_mfa = false where id;
      insert into public.org_billing_profiles (organization_id, legal_name, tax_kind, tax_number, address_line, billing_email)
        values ('${org.id}', 'RLS Prova', 'vkn', '1234567890', 'Prova adresi 1', 'rls-${RUN}@example.test');
      insert into public.plan_provider_refs (plan_id, provider, billing_period, provider_plan_ref) values ('kurumsal', 'pprls', 'monthly', '${pref}');
      insert into public.payment_unmatched_events (provider, provider_event_id, kind, occurred_at, subscription_ref_sha256)
        values ('pprls', '${RUN}-rls', 'refund', now(), repeat('a', 64));
      select set_config('request.jwt.claims', '${JSON.stringify({ sub, role: 'authenticated', aal })}', true);
      set local role authenticated;
      select 'SA=' || public.is_super_admin()::text;
      select 'PROFIL=' || count(*) from public.org_billing_profiles where organization_id = '${org.id}';
      select 'PLAN=' || count(*) from public.plan_provider_refs where provider = 'pprls';
      select 'ESLESMEYEN=' || count(*) from public.payment_unmatched_events where provider = 'pprls';
      do $t$ declare n int; begin
        update public.plan_provider_refs set provider_plan_ref = '${pref}-x' where provider = 'pprls';
        get diagnostics n = row_count; raise notice 'PLAN_GUNCELLE=%', n;
        update public.org_billing_profiles set legal_name = 'Değişti' where organization_id = '${org.id}';
        get diagnostics n = row_count; raise notice 'PROFIL_GUNCELLE=%', n;
        begin
          insert into public.plan_provider_refs (plan_id, provider, billing_period, provider_plan_ref) values ('kurumsal', 'pprls', 'yearly', '${pref}-y');
          raise notice 'PLAN_EKLE=tamam';
        exception when insufficient_privilege then raise notice 'PLAN_EKLE=red %', sqlstate;
        end;
      end $t$;
      rollback;`;
    const weakRun = psql(sql(weak.id, 'aal1'));
    assert.equal(weakRun.status, 0, weakRun.out);
    assert.match(weakRun.out, /SA=true/, `ön koşul: MFA bayrağı kapalıyken aal1 süper yönetici is_super_admin() = true olmalı: ${weakRun.out}`);
    for (const m of [/PROFIL=0/, /PLAN=0/, /ESLESMEYEN=0/, /PLAN_GUNCELLE=0/, /PROFIL_GUNCELLE=0/, /PLAN_EKLE=red 42501/]) {
      assert.match(weakRun.out, m, `aal1 süper yönetici: ${m} beklenirdi\n${weakRun.out}`);
    }
    // Karşı kontrol: aynı kullanıcı aal2 ile okur ve yazar
    const strong = psql(sql(weak.id, 'aal2'));
    assert.equal(strong.status, 0, strong.out);
    for (const m of [/PROFIL=1/, /PLAN=1/, /ESLESMEYEN=1/, /PLAN_GUNCELLE=1/, /PROFIL_GUNCELLE=1/, /PLAN_EKLE=tamam/]) assert.match(strong.out, m, strong.out);
    // billing.manage dalı değişmedi: ofis sahibi aal1 oturumla kendi profilini okur ve günceller; eşlemeleri / eşleşmeyenleri göremez
    const owner = psql(sql(org.owner.id, 'aal1'));
    assert.equal(owner.status, 0, owner.out);
    for (const m of [/SA=false/, /PROFIL=1/, /PLAN=0/, /ESLESMEYEN=0/, /PROFIL_GUNCELLE=1/, /PLAN_EKLE=red 42501/]) assert.match(owner.out, m, owner.out);
    // Kalıcı iz yok; bayrak açık
    assert.equal(((await service.from('plan_provider_refs').select('plan_id').eq('provider', 'pprls')).data ?? []).length, 0);
    assert.equal(((await service.from('org_billing_profiles').select('organization_id').eq('organization_id', org.id)).data ?? []).length, 0);
    assert.equal((await service.from('platform_settings').select('require_platform_admin_mfa').eq('id', true).single()).data.require_platform_admin_mfa, true);
  });
});
