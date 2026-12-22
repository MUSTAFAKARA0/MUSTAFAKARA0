/**
 * OP22 D-02 · KVKK: anonimleştirilen müşterinin talep kayıp notu (supabase/pending/20270614000001_lead_note_anonymize.sql, LN).
 *
 *   LN-01  anonimleştirme: talebin kayıp notu silinir; kayıp nedeni, sonuç ve aşama kalır (istatistik)
 *   LN-02  anonimleştirmeden sonra talep yeniden "Kaybedildi"ye taşınsa da yeni not yazılmaz
 *   LN-03  anonim OLMAYAN müşteri: not korunur (aşama değişmeyen güncellemede de; regresyon)
 *   LN-04  yedekten geri yükleme sonrası privacy_reapply_erasures: not yeniden silinir
 *   LN-06  tek seferlik temizlik (03): kural yokken anonimleştirilmiş müşterinin kalan notu silinir; başka not ve alan değişmez
 *   LN-05  nesne: tanımlayıcı, boş search_path, istemci çalıştıramaz; tetikleyici leads_stage_guard'dan sonra (psql)
 *
 * LN uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; LN testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const dbUrl = process.env.DB_URL;
const dbUrlLocal = !!dbUrl && /^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl);
const execFileP = promisify(execFile);
const APPLY = fileURLToPath(new URL('../../supabase/ops/lead_note_anonymize/03_apply.sql', import.meta.url));
const psqlSql = async (sql) => {
  assert.ok(dbUrlLocal, 'DB_URL yerel değil; test yalnızca yerel veritabanında çalışır');
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 24 });
  child.child.stdin.end(`${sql.trimEnd().replace(/;$/, '')};\n`);
  return (await child).stdout.trim();
};
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
if (!skip && !dbUrlLocal) {
  if (process.env.CI) throw new Error('CI: DB_URL yerel değil ya da tanımlı değil (LN)');
  skip = 'DB_URL yerel değil ya da tanımlı değil';
}

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ln-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let phoneSeq = 700;
const NOTE = 'Mehmet Bey bütçeyi eşine danışacak';

async function makeUser(label) {
  const email = `ln-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label) {
  const org = await service.from('organizations').insert({ slug: `lntest-${RUN}-${label}`, name: `LN ${label}`, reference_prefix: await freePrefix(service, 'L'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `LN ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', status: 'active' })).error);
  const owner = await makeUser(`${label}-owner`);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  const st = await service.from('pipeline_stages').select('id, system_key').eq('organization_id', org.data.id);
  assert.ifError(st.error);
  return { id: org.data.id, owner, stages: Object.fromEntries(st.data.map((s) => [s.system_key, s.id])) };
}

const phone = () => `0555 000 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
async function leadFor(org) {
  const c = await service.from('customers').insert({ organization_id: org, full_name: `Deneme ${++n}`, phone: phone() }).select('id').single();
  assert.ifError(c.error);
  const l = await service.from('leads').insert({ organization_id: org, customer_id: c.data.id }).select('id').single();
  assert.ifError(l.error);
  return { id: l.data.id, customerId: c.data.id };
}
const leadRow = async (id) =>
  (await service.from('leads').select('id, version, stage_id, outcome, lost_reason, lost_note, status').eq('id', id).single()).data;
async function moveTo(client, leadId, stage, extra = {}) {
  const l = await leadRow(leadId);
  const r = await client.rpc('crm_move_lead', { p_lead: leadId, p_stage: stage, p_version: l.version, ...extra });
  assert.ifError(r.error);
  return leadRow(leadId);
}
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

before(async () => {
  if (skip) return;
  const applied = await psqlSql("select to_regprocedure('public.leads_lost_note_scrub()') is not null");
  if (applied !== 't') {
    if (process.env.CI) throw new Error('CI: LN bekleyen migration (20270614000001_lead_note_anonymize) uygulanmamış');
    skip = 'LN bekleyen migration bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single()).data;
  await settings({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false });
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('LN talep kayıp notu anonimleştirme', () => {
  test('LN-01 anonimleştirme kayıp notunu siler; neden, sonuç ve aşama kalır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('anon');
    const O = o.owner.client;
    const l = await leadFor(o.id);
    const lost = await moveTo(O, l.id, o.stages.lost, { p_lost_reason: 'price', p_lost_note: NOTE });
    assert.equal(lost.lost_note, NOTE, 'not yazıldı (ön koşul)');
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: l.customerId })).error);
    const r = await leadRow(l.id);
    assert.equal(r.lost_note, null, 'kayıp notu silindi');
    assert.equal(r.lost_reason, 'price', 'kayıp nedeni (sabit liste) kalır');
    assert.equal(r.outcome, 'lost');
    assert.equal(r.stage_id, o.stages.lost);
    // Talep sayfasının okuduğu alan istemci oturumunda da boş
    const seen = await O.from('leads').select('lost_note').eq('id', l.id).maybeSingle();
    assert.ifError(seen.error);
    assert.equal(seen.data?.lost_note ?? null, null);
  });

  test('LN-02 anonimleştirmeden sonra yeni kayıp notu yazılamaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('rewrite');
    const O = o.owner.client;
    const l = await leadFor(o.id);
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: l.customerId })).error);
    const before = await leadRow(l.id);
    const mv = await O.rpc('crm_move_lead', { p_lead: l.id, p_stage: o.stages.lost, p_version: before.version, p_lost_reason: 'other', p_lost_note: 'Ayşe Hanım 0555 111 22 33' });
    const r = await leadRow(l.id);
    // Taşıma kabul edilse de reddedilse de anonim müşterinin talebinde not olmamalı
    if (!mv.error) assert.equal(r.outcome, 'lost', 'taşıma uygulandı');
    assert.equal(r.lost_note, null, 'anonim müşterinin talebine not yazılmaz');
  });

  test('LN-03 anonim olmayan müşterinin notu korunur', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('keep');
    const O = o.owner.client;
    const l = await leadFor(o.id);
    await moveTo(O, l.id, o.stages.lost, { p_lost_reason: 'financing', p_lost_note: 'Kredi onayı çıkmadı' });
    // Aşama değişmeyen güncelleme (öncelik) notu silmez
    assert.ifError((await O.from('leads').update({ priority: 'high' }).eq('id', l.id).select('id')).error);
    assert.equal((await leadRow(l.id)).lost_note, 'Kredi onayı çıkmadı');
    // Başka bir müşterinin anonimleştirilmesi bu talebi etkilemez
    const other = await leadFor(o.id);
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: other.customerId })).error);
    assert.equal((await leadRow(l.id)).lost_note, 'Kredi onayı çıkmadı');
  });

  test('LN-04 geri yükleme sonrası privacy_reapply_erasures notu yeniden siler', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('reapply');
    const O = o.owner.client;
    const l = await leadFor(o.id);
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: l.customerId })).error);
    // Yedekten geri yükleme benzetimi: müşteri anonim değilmiş gibi döner, talebe yeniden not yazılır
    assert.ifError((await service.from('customers').update({ full_name: 'Geri Yuklenen', phone: phone(), anonymized_at: null }).eq('id', l.customerId)).error);
    await moveTo(O, l.id, o.stages.negotiation);
    const back = await moveTo(O, l.id, o.stages.lost, { p_lost_reason: 'price', p_lost_note: NOTE });
    assert.equal(back.lost_note, NOTE, 'geri yüklenen veride not var (ön koşul)');
    const re = await service.rpc('privacy_reapply_erasures');
    assert.ifError(re.error);
    assert.ok(re.data.anonymized >= 1);
    assert.equal((await leadRow(l.id)).lost_note, null, 'defter yeniden uygulanınca not silinir');
  });

  test('LN-06 tek seferlik temizlik: kuraldan önce anonimleştirilmiş müşterinin notu silinir, başkası değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('backfill');
    const O = o.owner.client;
    const old = await leadFor(o.id);
    const keep = await leadFor(o.id);
    await moveTo(O, old.id, o.stages.lost, { p_lost_reason: 'price', p_lost_note: NOTE });
    await moveTo(O, keep.id, o.stages.lost, { p_lost_reason: 'financing', p_lost_note: 'Kredi onayı çıkmadı' });
    const keepBefore = await leadRow(keep.id);
    try {
      // Kuraldan önceki durum: tetikleyici yokken gerçek anonimleştirme → not kalır (düzeltilen kusur)
      await psqlSql('alter table public.leads disable trigger zz_lead_lost_note_scrub');
      assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: old.customerId })).error);
      assert.equal((await leadRow(old.id)).lost_note, NOTE, 'kural yokken not kalır (ön koşul)');
    } finally {
      // Runbook'un gerçek dosyası (gövdesi pending ile aynı: LR-14); tetikleyiciyi de yeniden kurar ve etkinleştirir
      await execFileP('psql', [dbUrl, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', APPLY], { maxBuffer: 1 << 24 });
    }
    const r = await leadRow(old.id);
    assert.equal(r.lost_note, null, 'tek seferlik temizlik notu sildi');
    assert.equal(r.lost_reason, 'price');
    assert.equal(r.outcome, 'lost');
    assert.equal(r.stage_id, o.stages.lost);
    assert.deepEqual(await leadRow(keep.id), keepBefore, 'anonim olmayan müşterinin talebi (not, sürüm) değişmez');
  });

  test('LN-05 nesne: tanımlayıcı, boş search_path, istemci çalıştıramaz, tetikleyici sırası', async (t) => {
    if (skip) return t.skip(skip);
    const row = await psqlSql(`select p.prosecdef, array_to_string(p.proconfig, ','),
        has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute')
      from pg_proc p where p.oid = to_regprocedure('public.leads_lost_note_scrub()')`);
    assert.equal(row, 't|search_path=""|f|f');
    const last = await psqlSql(`select max(t.tgname) from pg_trigger t
      where t.tgrelid = to_regclass('public.leads') and not t.tgisinternal and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16`);
    assert.equal(last, 'zz_lead_lost_note_scrub', 'notu geri yazan leads_stage_guard\'dan sonra, son BEFORE UPDATE tetikleyicisi');
  });
});
