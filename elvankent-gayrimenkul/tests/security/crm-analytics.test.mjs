/**
 * P2-E · CRM analitik — doğruluk, yetki ve paket testleri (yalnız yerel Supabase, sentetik veri, SABİT referans zamanı).
 *
 * Doğruluk testleri üretim fonksiyonunun mantığını tekrar ETMEZ: beklenen değerler aşağıdaki sentetik veri setinden
 * ELLE hesaplanmıştır (her satırın yanındaki açıklama). Veri seti psql ile, tetikleyiciler devre dışıyken, tam zaman
 * damgalarıyla kurulur (oluşturma zamanı geçmişe yazılabilsin diye); fonksiyon ise gerçek kullanıcı oturumuyla (RLS) çağrılır.
 *
 *   AN-01  Satış: kohort, ilk yanıt (medyan / %90 / dağılım), yanıtlanmamış, randevu, kaynak, huni, kapanış, görev
 *   AN-02  İstanbul gün sınırı: 23:59 ve 00:00 talepleri doğru güne; ay / yıl geçişi
 *   AN-03  küçük örneklem: payda < 5 → oran NULL, pay / payda döner; medyan n < 5 → NULL
 *   AN-04  as_of sonrası olaylar sayılmaz; doğrulanmamış (güvenlik kuralı öncesi) temaslar ayrıca sayılır
 *   AN-05  silinen talep hariç; aynı müşterinin iki talebi iki talep, bir müşteri
 *   AN-06  Başlangıç paketi: feature_unavailable (veri dönmez)
 *   AN-07  Profesyonel: Ekip fonksiyonu reddedilir; Satış çalışır
 *   AN-08  danışman: 'own' kapsamında yalnız kendi talepleri; 'all' kapsamında ofis toplamı; Ekip reddedilir
 *   AN-09  başka ofis: forbidden; izleyici: ofis toplamı
 *   AN-10  rol düşürülünce bir sonraki çağrı reddedilir
 *   AN-11  kısıtlı abonelik okunur; ziyaretçi (anon) çağıramaz
 *   AN-12  aralık > 366 gün, ters aralık, başlamamış dönem reddedilir
 *   AN-13  Ekip: atıf — talep sayıları güncel sorumluya, ilk yanıt teması kaydedene; atanmamış satırı; ofis toplamı Satış ile aynı;
 *          kapanıştaki sorumlu yalnız güvenilir geçmişte (aksi halde sayılmaz)
 *   AN-13b kapanıştaki sorumlu: güvenilir geçmişte devir sonrası kazanan sorumluya yazılır; anonimleştirilen talep sayılmaz
 *   AN-18  o andaki durum: as_of sonrası kazanma / tamamlanma sayılmaz; dönem sonundan sonra yeniden açılan talep geçmiş dönemin
 *          kapanışından düşmez (tekrar üretilebilir rapor)
 *   AN-19  küçük örneklem sınırı (4 / 5), gerçek sıfır ile veri yok ayrımı, randevu as_of anına göre
 *   AN-17  aşama atlama, geri taşıma ve yeniden açılan talep huniyi şişirmez (adım oranı ≤ %100)
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; analitik testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = !url || !anonKey || !serviceKey;
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (analitik veri seti psql ile kurulur)');
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : !dbUrl ? 'DB_URL tanımlı değil' : false;

const execFileP = promisify(execFile);
const psqlSql = async (sql) => {
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 24 });
  child.child.stdin.end(`${sql}\n`);
  return (await child).stdout.trim();
};

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `An-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let n = 0;

// SABİT referans zamanı ve dönem (İstanbul): 1–30 Kasım 2026, as_of 30 Kasım 12:00
const AS_OF = '2026-11-30T12:00:00+03:00';
const FROM = '2026-11-01';
const TO = '2026-11-30';

async function makeUser(label) {
  const email = `an-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'kurumsal', scope = 'all') {
  const org = await service
    .from('organizations')
    .insert({ slug: `antest-${RUN}-${label}`, name: `Analitik ${label}`, reference_prefix: await freePrefix(service, 'N'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Analitik ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const sales = (client, org, extra = {}) =>
  client.rpc('crm_analytics', { p_org: org, p_from: extra.from ?? FROM, p_to: extra.to ?? TO, p_as_of: extra.asOf ?? AS_OF, p_scope: extra.scope ?? 'office' });
const agents = (client, org, extra = {}) =>
  client.rpc('crm_analytics_agents', { p_org: org, p_from: extra.from ?? FROM, p_to: extra.to ?? TO, p_as_of: extra.asOf ?? AS_OF });
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const ratio = (num, den, rate = null) => ({ num, den, rate });

/**
 * Sentetik ofis verisi (yerel saat İstanbul, +03). Talepler ve ELLE beklenen etkileri:
 *  L1  02.11 10:00 website  a   call(a) +0,5 sa · new→contacted→appointment→won (10.11) · randevu tamamlandı
 *  L2  03.11 09:00 website  a   whatsapp(b) +3 sa · new→contacted→new→contacted (geri taşıma) · randevu talep edildi
 *  L3  05.11 08:00 phone    b   not(b) +5 dk (temas DEĞİL) · call(b) +26 sa · new→contacted→lost (20.11, price)
 *  L4  06.11 10:00 listing  b   temas yok (call 01.12 = as_of SONRASI) · new · randevu 02.12 (as_of sonrası)
 *  L5  07.11 10:00 website  —   yalnız durum değişikliği (temas DEĞİL) · new→contacted→won→contacted (yeniden açıldı)
 *  L6  25.10 10:00 website  a   kohort DIŞI · won 12.11 → kapanış kümesinde
 *  L7  08.11 10:00 website  a   SİLİNMİŞ → hariç
 *  L8  01.12 10:00 website  a   dönem DIŞI
 *  L9  09.11 10:00 manual   a   email(a) +0,5 sa · new→negotiation (aşama atlama)
 *  L10 10.11 10:00 website  a   call(a) +2 sa · new · iki randevu (biri onaylı, biri talep) → dönüşüm 1 kez
 *  L11 11.11 10:00 phone    b   kullanıcısız 'call' (created_by boş → temas DEĞİL) · new · randevu iptal → dönüşüm yok
 *  L12 30.11 00:00 website  —   L1 ile AYNI müşteri · new (gün sınırı: 30.11'e ait)
 *  L13 31.10 23:59 website  —   kohort DIŞI (31.10'a ait)
 */
async function seed(o) {
  const { a, b } = o.u;
  const sql = `
begin;
set local session_replication_role = replica;
create temp table st on commit drop as select system_key k, id from public.pipeline_stages where organization_id = '${o.id}';
create temp table cu on commit drop as
  select g as i, gen_random_uuid() as id from generate_series(1, 13) g;
insert into public.customers (id, organization_id, full_name, phone, created_at, updated_at)
  select id, '${o.id}', 'Analitik ' || i, '0555 40' || lpad(i::text, 1, '0') || ' ${RUN.slice(0, 2)} ' || lpad(i::text, 2, '0'), '2026-10-01T00:00:00+03', '2026-10-01T00:00:00+03' from cu;
create temp table ld (i int, id uuid, cu int, created timestamptz, src text, who uuid, stage text, outcome text, changed timestamptz, lost text, deleted timestamptz) on commit drop;
insert into ld values
  (1,  gen_random_uuid(), 1,  '2026-11-02T10:00:00+03', 'website', '${a.id}', 'won', 'won', '2026-11-10T10:00:00+03', null, null),
  (2,  gen_random_uuid(), 2,  '2026-11-03T09:00:00+03', 'website', '${a.id}', 'contacted', null, '2026-11-04T09:00:00+03', null, null),
  (3,  gen_random_uuid(), 3,  '2026-11-05T08:00:00+03', 'phone',   '${b.id}', 'lost', 'lost', '2026-11-20T10:00:00+03', 'price', null),
  (4,  gen_random_uuid(), 4,  '2026-11-06T10:00:00+03', 'listing', '${b.id}', 'new', null, '2026-11-06T10:00:00+03', null, null),
  (5,  gen_random_uuid(), 5,  '2026-11-07T10:00:00+03', 'website', null,      'contacted', null, '2026-11-15T10:00:00+03', null, null),
  (6,  gen_random_uuid(), 6,  '2026-10-25T10:00:00+03', 'website', '${a.id}', 'won', 'won', '2026-11-12T10:00:00+03', null, null),
  (7,  gen_random_uuid(), 7,  '2026-11-08T10:00:00+03', 'website', '${a.id}', 'new', null, '2026-11-08T10:00:00+03', null, '2026-11-09T10:00:00+03'),
  (8,  gen_random_uuid(), 8,  '2026-12-01T10:00:00+03', 'website', '${a.id}', 'new', null, '2026-12-01T10:00:00+03', null, null),
  (9,  gen_random_uuid(), 9,  '2026-11-09T10:00:00+03', 'manual',  '${a.id}', 'negotiation', null, '2026-11-12T10:00:00+03', null, null),
  (10, gen_random_uuid(), 10, '2026-11-10T10:00:00+03', 'website', '${a.id}', 'new', null, '2026-11-10T10:00:00+03', null, null),
  (11, gen_random_uuid(), 11, '2026-11-11T10:00:00+03', 'phone',   '${b.id}', 'new', null, '2026-11-11T10:00:00+03', null, null),
  (12, gen_random_uuid(), 1,  '2026-11-30T00:00:00+03', 'website', null,      'new', null, '2026-11-30T00:00:00+03', null, null),
  (13, gen_random_uuid(), 13, '2026-10-31T23:59:00+03', 'website', null,      'new', null, '2026-10-31T23:59:00+03', null, null);
insert into public.leads (id, organization_id, customer_id, created_at, updated_at, source, status, assigned_to, stage_id, stage_changed_at, outcome, lost_reason, deleted_at, version)
  select ld.id, '${o.id}', cu.id, ld.created, ld.created, ld.src::public.lead_source,
         case when ld.outcome is not null then 'closed' else 'new' end::public.lead_status,
         ld.who, (select id from st where k = ld.stage), ld.changed, ld.outcome, ld.lost, ld.deleted, 1
    from ld join cu on cu.i = ld.cu;
-- Aşama olayları (to = ulaşılan aşama)
insert into public.lead_stage_events (organization_id, lead_id, to_stage_id, outcome, lost_reason, created_at)
  select '${o.id}', ld.id, (select id from st where k = e.k), case when e.k in ('won', 'lost') then e.k end, case when e.k = 'lost' then 'price' end, e.t::timestamptz
    from (values
      (1, 'new', '2026-11-02T10:00:00+03'), (1, 'contacted', '2026-11-03T10:00:00+03'), (1, 'appointment', '2026-11-05T10:00:00+03'), (1, 'won', '2026-11-10T10:00:00+03'),
      (2, 'new', '2026-11-03T09:00:00+03'), (2, 'contacted', '2026-11-03T12:00:00+03'), (2, 'new', '2026-11-04T08:00:00+03'), (2, 'contacted', '2026-11-04T09:00:00+03'),
      (3, 'new', '2026-11-05T08:00:00+03'), (3, 'contacted', '2026-11-06T10:00:00+03'), (3, 'lost', '2026-11-20T10:00:00+03'),
      (4, 'new', '2026-11-06T10:00:00+03'),
      (5, 'new', '2026-11-07T10:00:00+03'), (5, 'contacted', '2026-11-08T10:00:00+03'), (5, 'won', '2026-11-12T10:00:00+03'), (5, 'contacted', '2026-11-15T10:00:00+03'),
      (6, 'new', '2026-10-25T10:00:00+03'), (6, 'won', '2026-11-12T10:00:00+03'),
      (9, 'new', '2026-11-09T10:00:00+03'), (9, 'negotiation', '2026-11-12T10:00:00+03'),
      (10, 'new', '2026-11-10T10:00:00+03'), (11, 'new', '2026-11-11T10:00:00+03'), (12, 'new', '2026-11-30T00:00:00+03')
    ) e (i, k, t) join ld on ld.i = e.i;
-- Etkinlikler
insert into public.lead_activities (organization_id, lead_id, kind, body, created_by, created_at)
  select '${o.id}', ld.id, e.k::public.lead_activity_kind, 'kayıt', e.who::uuid, e.t::timestamptz
    from (values
      (1, 'call', '${a.id}', '2026-11-02T10:30:00+03'),
      (2, 'whatsapp', '${b.id}', '2026-11-03T12:00:00+03'),
      (3, 'note', '${b.id}', '2026-11-05T08:05:00+03'), (3, 'call', '${b.id}', '2026-11-06T10:00:00+03'),
      (4, 'call', '${b.id}', '2026-12-01T10:00:00+03'),
      (5, 'status_change', '${a.id}', '2026-11-08T10:00:00+03'),
      (9, 'email', '${a.id}', '2026-11-09T10:30:00+03'),
      (10, 'call', '${a.id}', '2026-11-10T12:00:00+03'),
      (11, 'call', null, '2026-11-11T11:00:00+03')
    ) e (i, k, who, t) join ld on ld.i = e.i;
-- Randevular
insert into public.appointments (organization_id, customer_id, lead_id, scheduled_at, status, assigned_to, created_at, updated_at)
  select '${o.id}', cu.id, ld.id, e.s::timestamptz, e.st::public.appointment_status, ld.who, e.c::timestamptz, e.c::timestamptz
    from (values
      (1, '2026-11-06T14:00:00+03', 'completed', '2026-11-04T10:00:00+03'),
      (2, '2026-12-05T14:00:00+03', 'requested', '2026-11-05T10:00:00+03'),
      (10, '2026-11-20T14:00:00+03', 'confirmed', '2026-11-11T10:00:00+03'), (10, '2026-11-22T14:00:00+03', 'requested', '2026-11-12T10:00:00+03'),
      (11, '2026-11-25T14:00:00+03', 'cancelled', '2026-11-12T10:00:00+03'),
      (4, '2026-12-10T14:00:00+03', 'requested', '2026-12-02T10:00:00+03')
    ) e (i, s, st, c) join ld on ld.i = e.i join cu on cu.i = ld.cu;
-- Görevler (a): zamanında, geç, gecikmiş açık, tüm gün (30.11 → gün sonu > as_of: henüz vadesi gelmedi), iptal, dönem dışı
insert into public.tasks (organization_id, title, due_at, all_day, status, completed_at, assigned_to, created_by, created_at, updated_at, status_changed_at)
  select '${o.id}', e.t, e.d::timestamptz, e.ad, e.s, e.c::timestamptz, '${a.id}', '${a.id}', '2026-11-01T09:00:00+03', '2026-11-01T09:00:00+03', '2026-11-01T09:00:00+03'
    from (values
      ('zamaninda', '2026-11-15T10:00:00+03', false, 'done', '2026-11-14T10:00:00+03'),
      ('gec', '2026-11-16T10:00:00+03', false, 'done', '2026-11-18T10:00:00+03'),
      ('geciken', '2026-11-20T10:00:00+03', false, 'open', null),
      ('tumgun', '2026-11-30T00:00:00+03', true, 'open', null),
      ('iptal', '2026-11-25T10:00:00+03', false, 'cancelled', null),
      ('disari', '2026-12-05T10:00:00+03', false, 'open', null)
    ) e (t, d, ad, s, c);
commit;`;
  await psqlSql(sql);
}

let prevSettings;
after(async () => {
  if (missing) return;
  if (prevSettings) await service.from('platform_settings').update(prevSettings).eq('id', true);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('AN CRM analitik', () => {
  let o;
  before(async () => {
    if (skip) return;
    const probe = await service.rpc('crm_analytics', {
      p_org: '00000000-0000-0000-0000-000000000000',
      p_from: FROM,
      p_to: TO,
      p_as_of: AS_OF,
      p_scope: 'office',
    });
    if (probe.error && /Could not find the function|PGRST202/.test(errText(probe))) {
      if (process.env.CI) throw new Error('CI: P2-E bekleyen migration (AN) uygulanmamış');
      skip = 'P2-E bekleyen migration (AN) bu veritabanında uygulanmamış (supabase/pending)';
      return;
    }
    // Canlıdaki gibi paket matrisi açık (P2-0)
    prevSettings = (await service.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single()).data;
    assert.ifError((await service.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true)).error);
    o = await makeOrg('main', { owner: 'owner', admin: 'admin', a: 'agent', b: 'agent', v: 'viewer' });
    await seed(o);
  });

  test('AN-01 Satış: elle hesaplanmış değerler', async (t) => {
    if (skip) return t.skip(skip);
    const r = await sales(o.u.owner.client, o.id);
    assert.ifError(r.error);
    const d = r.data;
    const c = d.cohort;
    // Kohort: L1 L2 L3 L4 L5 L9 L10 L11 L12 = 9 (L6 ekim, L7 silinmiş, L8 aralık, L13 31.10 23:59)
    assert.equal(c.leads, 9);
    assert.equal(c.customers, 8, 'L12, L1 ile aynı müşteri');
    // İlk temas: L1 0,5 · L2 3 · L3 26 · L9 0,5 · L10 2 (n=5) → sıralı 0,5 0,5 2 3 26 → medyan 2; %90 = 3 + 0,6·23 = 16,8
    assert.deepEqual(c.response_hours, { n: 5, median: 2, p90: 16.8 });
    assert.deepEqual(c.response_buckets, { lt1h: 2, h1_4: 2, h4_24: 0, gt24h: 1, none: 4 });
    // Yanıtlanmamış açık: L4 (temas as_of sonrası), L5 (yalnız durum değişikliği), L11 (kullanıcısız), L12
    assert.equal(c.unanswered_open, 4);
    assert.equal(c.closed_without_contact, 0);
    assert.deepEqual(c.contacted, ratio(5, 9, 0.5556));
    // Randevu: L1 L2 L10 (L10 iki randevu → 1), L11 iptal, L4 as_of sonrası
    assert.deepEqual(c.appointment, ratio(3, 9, 0.3333));
    assert.deepEqual(c.appointment_completed, ratio(1, 9, 0.1111));
    assert.deepEqual(c.won_to_date, ratio(1, 9, 0.1111), 'yalnız L1 (L5 yeniden açıldı)');
    // Kaynaklar: website L1 L2 L5 L10 L12 = 5 (randevu L1 L2 L10 = 3, kazanma L1); phone L3 L11; listing L4; manual L9
    assert.deepEqual(d.sources, [
      { source: 'website', leads: 5, appointment: ratio(3, 5, 0.6), won: ratio(1, 5, 0.2) },
      { source: 'phone', leads: 2, appointment: ratio(0, 2), won: ratio(0, 2) },
      { source: 'listing', leads: 1, appointment: ratio(0, 1), won: ratio(0, 1) },
      { source: 'manual', leads: 1, appointment: ratio(0, 1), won: ratio(0, 1) },
    ]);
    // Kapanış (dönemde kapanan): L1 won 10.11, L6 won 12.11 (kohort dışı), L3 lost 20.11; L5 yeniden açıldı → değil
    assert.equal(d.closing.won, 2);
    assert.equal(d.closing.lost, 1);
    assert.deepEqual(d.closing.win_rate, ratio(2, 3));
    assert.deepEqual(d.closing.days_to_win, { n: 2, median: null, p90: null });
    assert.deepEqual(d.closing.lost_reasons, [{ reason: 'price', count: 1 }]);
    // Görevler: vadesi dönemde 5 (iptal hariç 4): zamanında 1, geç 1, gecikmiş açık 1, tüm gün 30.11 henüz vadesi gelmedi 1, iptal 1
    assert.deepEqual(
      { ...d.tasks, on_time_rate: undefined },
      { due: 4, on_time: 1, late: 1, overdue_open: 1, not_yet_due: 1, cancelled: 1, on_time_rate: undefined },
    );
    assert.deepEqual(d.tasks.on_time_rate, ratio(1, 3));
    assert.equal(d.as_of.slice(0, 19), '2026-11-30T09:00:00');
  });

  test('AN-17 huni: atlama, geri taşıma, yeniden açma', async (t) => {
    if (skip) return t.skip(skip);
    const d = (await sales(o.u.owner.client, o.id)).data;
    const f = Object.fromEntries(d.funnel.stages.map((s) => [s.system_key, s]));
    // Ulaşan: new 9 · contacted L1 L2 L3 L5 = 4 (L2 geri taşındı, bir kez) · meeting 0 · appointment L1 · follow_up 0 · negotiation L9
    assert.deepEqual(
      d.funnel.stages.map((s) => [s.system_key, s.reached]),
      [
        ['new', 9],
        ['contacted', 4],
        ['meeting', 0],
        ['appointment', 1],
        ['follow_up', 0],
        ['negotiation', 1],
      ],
    );
    assert.equal(f.new.from_previous, null);
    assert.deepEqual(f.contacted.from_previous, ratio(4, 9, 0.4444));
    assert.deepEqual(f.meeting.from_previous, ratio(0, 4));
    assert.deepEqual(f.appointment.from_previous, ratio(0, 0), 'ortak küme: meeting→appointment geçen yok (L1 atladı)');
    // Atlayan: contacted'ı atlayan L9 · meeting'i atlayan L1 L9 L5(won olayı) · appointment'ı atlayan L9 L5 · negotiation'ı atlayan L1 L5
    assert.deepEqual(
      d.funnel.stages.map((s) => [s.system_key, s.skipped]),
      [
        ['new', 0],
        ['contacted', 1],
        ['meeting', 3],
        ['appointment', 2],
        ['follow_up', 3],
        ['negotiation', 2],
      ],
    );
    for (const s of d.funnel.stages) if (s.from_previous?.rate != null) assert.ok(s.from_previous.rate <= 1);
    assert.deepEqual([d.funnel.won, d.funnel.lost, d.funnel.open], [1, 1, 7]);
  });

  test('AN-02 gün sınırı, ay ve yıl geçişi', async (t) => {
    if (skip) return t.skip(skip);
    const nov30 = (await sales(o.u.owner.client, o.id, { from: '2026-11-30', to: '2026-11-30' })).data.cohort.leads;
    assert.equal(nov30, 1, 'L12 (30.11 00:00) 30 Kasım');
    const oct = (await sales(o.u.owner.client, o.id, { from: '2026-10-31', to: '2026-10-31' })).data.cohort.leads;
    assert.equal(oct, 1, 'L13 (31.10 23:59) 31 Ekim');
    // Yıl geçişi: 2025-12-15 … 2026-01-15, as_of 2026-01-20 → kayıt yok ama hata yok
    const y = await sales(o.u.owner.client, o.id, { from: '2025-12-15', to: '2026-01-15', asOf: '2026-01-20T00:00:00+03:00' });
    assert.ifError(y.error);
    assert.equal(y.data.cohort.leads, 0);
    assert.deepEqual(y.data.cohort.response_hours, { n: 0, median: null, p90: null });
    // as_of dönem içinde: pencere sonu as_of
    const mid = (await sales(o.u.owner.client, o.id, { asOf: '2026-11-06T09:00:00+03:00' })).data;
    assert.equal(mid.cohort.leads, 3, 'L1 L2 L3 (L4 06.11 10:00 as_of sonrası)');
  });

  test('AN-04 doğrulanmamış temas ve as_of', async (t) => {
    if (skip) return t.skip(skip);
    const d = (await sales(o.u.owner.client, o.id)).data;
    assert.ok(d.data_since.activity_integrity, 'yürürlük anı döner');
    assert.equal(d.cohort.response_unverified, 5, 'veri seti güvenlik kuralından önce: 5 temasın hepsi doğrulanmamış');
    const later = (await sales(o.u.owner.client, o.id, { asOf: new Date().toISOString() })).data;
    assert.equal(later.cohort.response_buckets.none, 3, 'as_of bugün: L4 teması (01.12) artık sayılır');
    // Gelecek referans zamanı reddedilir
    assert.match(errText(await sales(o.u.owner.client, o.id, { asOf: new Date(Date.now() + 3_600_000).toISOString() })), /invalid_range/);
  });

  test('AN-05 / AN-08 / AN-09 kapsam ve görünürlük', async (t) => {
    if (skip) return t.skip(skip);
    // 'all' kapsamlı danışman ofis toplamını görür; 'mine' yalnız kendi (a: L1 L2 L9 L10)
    const office = (await sales(o.u.a.client, o.id)).data;
    assert.equal(office.cohort.leads, 9);
    const mine = (await sales(o.u.a.client, o.id, { scope: 'mine' })).data;
    assert.equal(mine.cohort.leads, 4);
    assert.deepEqual(mine.cohort.appointment, ratio(3, 4));
    // İzleyici: ofis toplamı
    assert.equal((await sales(o.u.v.client, o.id)).data.cohort.leads, 9);
    // Danışman Ekip fonksiyonunu çağıramaz
    assert.match(errText(await agents(o.u.a.client, o.id)), /forbidden/);
    assert.match(errText(await agents(o.u.v.client, o.id)), /forbidden/);
    // 'own' kapsamı: aynı verinin kopyası 'own' ofiste → danışman ofis kapsamı istese de yalnız RLS'in gösterdiği
    await service.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', o.id);
    try {
      const own = (await sales(o.u.b.client, o.id)).data;
      assert.equal(own.cohort.leads, 3, "b ('own'): L3 L4 L11");
    } finally {
      await service.from('crm_settings').update({ agent_scope: 'all' }).eq('organization_id', o.id);
    }
    // Başka ofis
    const other = await makeOrg('other', { owner: 'owner' });
    assert.match(errText(await sales(other.u.owner.client, o.id)), /forbidden/);
    assert.match(errText(await sales(o.u.owner.client, other.id)), /forbidden/);
    assert.match(errText(await sales(anon, o.id)), /forbidden|permission denied/);
  });

  test('AN-06 / AN-07 paketler', async (t) => {
    if (skip) return t.skip(skip);
    const basic = await makeOrg('basic', { owner: 'owner' }, 'baslangic');
    const rb = await sales(basic.u.owner.client, basic.id);
    assert.match(errText(rb), /feature_unavailable/);
    assert.equal(rb.data, null);
    assert.match(errText(await agents(basic.u.owner.client, basic.id)), /feature_unavailable/);
    const pro = await makeOrg('pro', { owner: 'owner' }, 'profesyonel');
    assert.ifError((await sales(pro.u.owner.client, pro.id)).error);
    assert.match(errText(await agents(pro.u.owner.client, pro.id)), /feature_unavailable/);
  });

  test('AN-10 / AN-11 rol düşürme ve kısıtlı abonelik', async (t) => {
    if (skip) return t.skip(skip);
    const x = await makeOrg('role', { owner: 'owner', m: 'admin' });
    assert.ifError((await agents(x.u.m.client, x.id)).error);
    assert.ifError((await service.from('organization_members').update({ role: 'agent' }).eq('organization_id', x.id).eq('user_id', x.u.m.id)).error);
    assert.match(errText(await agents(x.u.m.client, x.id)), /forbidden/);
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', x.id).eq('user_id', x.u.m.id)).error);
    assert.match(errText(await sales(x.u.m.client, x.id)), /forbidden/);
    // Abonelik sona erdi (okunur paket kümesi korunur): analitik okunur
    assert.ifError((await service.from('subscriptions').update({ status: 'cancelled' }).eq('organization_id', x.id)).error);
    assert.ifError((await sales(x.u.owner.client, x.id)).error);
  });

  test('AN-12 aralık doğrulama', async (t) => {
    if (skip) return t.skip(skip);
    assert.match(errText(await sales(o.u.owner.client, o.id, { from: '2025-11-29', to: '2026-11-30' })), /invalid_range/);
    assert.ifError((await sales(o.u.owner.client, o.id, { from: '2025-11-30', to: '2026-11-30' })).error, '366 gün kabul');
    assert.match(errText(await sales(o.u.owner.client, o.id, { from: '2026-11-30', to: '2026-11-01' })), /invalid_range/);
    assert.match(errText(await sales(o.u.owner.client, o.id, { from: '2026-12-01', to: '2026-12-31' })), /invalid_range/, 'as_of 30.11: dönem başlamadı');
    assert.match(errText(await sales(o.u.owner.client, o.id, { scope: 'all' })), /invalid_scope/);
  });

  test('AN-13 Ekip: atıf ve tutarlılık', async (t) => {
    if (skip) return t.skip(skip);
    const r = await agents(o.u.owner.client, o.id);
    assert.ifError(r.error);
    const rows = Object.fromEntries(r.data.rows.map((x) => [x.user_id ?? 'none', x]));
    const { a, b } = o.u;
    // Güncel sorumlu: a L1 L2 L9 L10 · b L3 L4 L11 · atanmamış L5 L12
    assert.deepEqual([rows[a.id].leads, rows[b.id].leads, rows.none.leads], [4, 3, 2]);
    assert.deepEqual([rows[a.id].unanswered_open, rows[b.id].unanswered_open, rows.none.unanswered_open], [0, 2, 2]);
    // İlk yanıt teması KAYDEDENE: a → L1 L9 L10 (3) · b → L2 (a'nın talebi) L3 (2)
    assert.deepEqual([rows[a.id].first_contacts, rows[b.id].first_contacts, rows.none.first_contacts], [3, 2, null]);
    assert.deepEqual(rows[a.id].response_hours, { n: 3, median: null, p90: null });
    // Kapanış (güncel sorumlu): a L1 L6 kazandı · b L3 kaybetti
    assert.deepEqual([rows[a.id].won_current, rows[b.id].lost_current], [2, 1]);
    // Kapanıştaki sorumlu: veri seti güvenlik kuralından önce → güvenilir geçmiş yok → 0 (uydurulmaz)
    assert.equal(rows[a.id].won_at_close, 0);
    assert.deepEqual(rows[a.id].tasks, { on_time: ratio(1, 3), overdue_open: 1 });
    // Ofis toplamı Satış fonksiyonuyla birebir aynı
    const s = (await sales(o.u.owner.client, o.id)).data;
    assert.equal(r.data.office, undefined, 'ofis toplamı Satış fonksiyonundan (uygulama aynı as_of ile çağırır)');
    // Satır toplamı = ofis kohortu
    assert.equal(
      r.data.rows.reduce((t2, x) => t2 + x.leads, 0),
      s.cohort.leads,
    );
    // Danışman olmayan izleyici satırı: aktif üye olarak listelenir, sayılar 0
    assert.equal(rows[o.u.v.id].leads, 0);
  });

  test('AN-13b kapanıştaki sorumlu (güvenilir geçmiş)', async (t) => {
    if (skip) return t.skip(skip);
    const k = await makeOrg('close', { owner: 'owner', a: 'agent', b: 'agent' });
    const won = (await service.from('pipeline_stages').select('id').eq('organization_id', k.id).eq('system_key', 'won').single()).data.id;
    const mk = async () => {
      const c = await service
        .from('customers')
        .insert({ organization_id: k.id, full_name: 'Kapanış', phone: `0555 41${String(++n).padStart(5, '0')}` })
        .select('id')
        .single();
      const l = await k.u.owner.client
        .from('leads')
        .insert({ organization_id: k.id, customer_id: c.data.id, assigned_to: k.u.a.id })
        .select('id, version')
        .single();
      assert.ifError(l.error);
      return { lead: l.data.id, customer: c.data.id };
    };
    const one = await mk();
    const two = await mk();
    // a → b devri, sonra kazanma (yeni talep: güvenlik kuralından SONRA oluşturuldu → geçmiş güvenilir)
    for (const x of [one, two]) {
      assert.ifError((await k.u.owner.client.from('leads').update({ assigned_to: k.u.b.id }).eq('id', x.lead)).error);
      const v = (await service.from('leads').select('version').eq('id', x.lead).single()).data.version;
      const m = await k.u.owner.client.rpc('crm_move_lead', {
        p_lead: x.lead,
        p_stage: won,
        p_version: v,
        p_request: crypto.randomUUID(),
        p_lost_reason: null,
        p_lost_note: null,
      });
      assert.ifError(m.error);
    }
    // İkinci talebin müşterisi anonimleştirilir → devir üst verisi temizlenir → güvenilir değil, sayılmaz
    assert.ifError((await k.u.owner.client.rpc('crm_anonymize_customer', { p_customer: two.customer })).error);
    const now = new Date(Date.now() + 60_000);
    // Dün–bugün penceresi: test gece yarısına denk gelse de kayıtlar pencerede kalır
    const ist = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
    const r = await agents(k.u.owner.client, k.id, { from: ist(new Date(now - 86_400_000)), to: ist(now), asOf: now.toISOString() });
    assert.ifError(r.error);
    const rows = Object.fromEntries(r.data.rows.map((x) => [x.user_id ?? 'none', x]));
    assert.deepEqual([rows[k.u.b.id].won_current, rows[k.u.b.id].won_at_close, rows[k.u.a.id].won_at_close], [2, 1, 0]);
  });

  test('AN-18 o andaki durum ve tekrar üretilebilirlik', async (t) => {
    if (skip) return t.skip(skip);
    // as_of 09.11 12:00: L1 henüz kazanılmadı (10.11), L6 henüz kazanılmadı (12.11) → kapanış 0, kazanılan 0
    const early = (await sales(o.u.owner.client, o.id, { from: '2026-11-01', to: '2026-11-09', asOf: '2026-11-09T12:00:00+03:00' })).data;
    assert.deepEqual([early.closing.won, early.closing.lost, early.funnel.won, early.cohort.won_to_date.num], [0, 0, 0, 0]);
    // 1–12 Kasım, as_of bugün: L5 12.11'de kazanıldı, 15.11'de (dönem SONRASI) yeniden açıldı → bu dönemin kapanışında KALIR
    const past = (await sales(o.u.owner.client, o.id, { from: '2026-11-01', to: '2026-11-12', asOf: new Date().toISOString() })).data;
    assert.equal(past.closing.won, 3, 'L1, L6 ve L5 (sonradan yeniden açılması geçmişi değiştirmez)');
    // Bütün Kasım: L5 dönem içinde yeniden açıldı → kapanış değil
    assert.equal((await sales(o.u.owner.client, o.id, { asOf: new Date().toISOString() })).data.closing.won, 2);
    // Görev: 'gec' (vade 16.11) 18.11'de tamamlandı; as_of 17.11 12:00 → o anda AÇIK ve gecikmiş
    const mid = (await sales(o.u.owner.client, o.id, { from: '2026-11-01', to: '2026-11-17', asOf: '2026-11-17T12:00:00+03:00' })).data;
    assert.deepEqual([mid.tasks.on_time, mid.tasks.late, mid.tasks.overdue_open], [1, 0, 1]);
    // Huni, as_of 04.11 12:00: kohort L1 L2. L1'in 05.11 'appointment' olayı as_of SONRASI → sayılmaz; L2 geri taşındı → bir kez
    const h = (await sales(o.u.owner.client, o.id, { from: '2026-11-01', to: '2026-11-04', asOf: '2026-11-04T12:00:00+03:00' })).data;
    assert.deepEqual(
      h.funnel.stages.filter((x) => x.reached > 0).map((x) => [x.system_key, x.reached]),
      [
        ['new', 2],
        ['contacted', 2],
      ],
    );
  });

  test('AN-19 küçük örneklem sınırı, sıfır / veri yok, as_of sonrası iptal', async (t) => {
    if (skip) return t.skip(skip);
    const r = async (num, den) => (await o.u.owner.client.rpc('_crm_an_ratio', { p_num: num, p_den: den })).data;
    assert.deepEqual(await r(4, 4), { num: 4, den: 4, rate: null }, 'payda 4 → oran yok');
    assert.deepEqual(await r(5, 5), { num: 5, den: 5, rate: 1 }, 'payda 5 → oran var');
    assert.deepEqual(await r(0, 5), { num: 0, den: 5, rate: 0 }, 'gerçek sıfır');
    assert.deepEqual(await r(0, 0), { num: 0, den: 0, rate: null }, 'veri yok');
    const st = async (vals) => (await o.u.owner.client.rpc('_crm_an_stat', { p_vals: vals })).data;
    assert.deepEqual(await st([1, 2, 3, 4]), { n: 4, median: null, p90: null });
    assert.equal((await st([1, 2, 3, 4, 5])).median, 3);
    // as_of 11.11 12:00: L10'un ilk randevusu (11.11 10:00 oluşturuldu) var; L11'in randevusu 12.11'de oluşturuldu → henüz yok
    const d = (await sales(o.u.owner.client, o.id, { from: '2026-11-10', to: '2026-11-11', asOf: '2026-11-11T12:00:00+03:00' })).data;
    assert.deepEqual(d.cohort.appointment, ratio(1, 2), 'L10 (randevu 11.11 10:00) evet, L11 (randevu 12.11) henüz yok');
    // as_of 13.11: L11'in tek randevusu iptal edilmiş (iptal zamanı yoksa güncelleme zamanı 12.11)
    const late = (await sales(o.u.owner.client, o.id, { from: '2026-11-11', to: '2026-11-11', asOf: '2026-11-13T00:00:00+03:00' })).data;
    assert.deepEqual(late.cohort.appointment, ratio(0, 1), 'L11 tek randevusu iptal edildi');
    // Sonradan iptal: L4'e 07.11'de randevu, 25.11'de iptal → as_of 20.11'de randevulu, as_of 30.11'de değil
    const l4 = await psqlSql(
      `select l.id from public.leads l join public.customers c on c.id = l.customer_id where l.organization_id = '${o.id}' and l.source = 'listing'`,
    );
    const ap = await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.appointments (organization_id, customer_id, lead_id, scheduled_at, status, created_at, updated_at, cancelled_at)
      select l.organization_id, l.customer_id, l.id, '2026-11-28T10:00:00+03', 'cancelled', '2026-11-07T10:00:00+03', '2026-11-25T10:00:00+03', '2026-11-25T10:00:00+03'
        from public.leads l where l.id = '${l4}' returning id; commit;`);
    try {
      const before = (await sales(o.u.owner.client, o.id, { from: '2026-11-06', to: '2026-11-06', asOf: '2026-11-20T12:00:00+03:00' })).data;
      assert.deepEqual(before.cohort.appointment, ratio(1, 1), 'as_of 20.11: randevu henüz iptal edilmemişti');
      const after = (await sales(o.u.owner.client, o.id, { from: '2026-11-06', to: '2026-11-06' })).data;
      assert.deepEqual(after.cohort.appointment, ratio(0, 1), 'as_of 30.11: iptal edilmiş');
    } finally {
      const apId = ap.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0];
      if (apId) await psqlSql(`delete from public.appointments where id = '${apId}'`);
    }
  });
});
