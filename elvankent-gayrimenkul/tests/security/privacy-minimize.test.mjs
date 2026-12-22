/**
 * KV-IP / KV-MASK · KVKK veri azaltma (supabase/pending/20270614000005_privacy_minimize.sql, PM).
 *
 *   PM-01  iletişim formu ve randevu isteği olayında IP özeti yok; olay, form sayısı ve talebin hız sınırı özeti yerinde
 *   PM-02  kötüye kullanım sınırları aynen: aynı IP'den 4. form reddedilir; görüntülenme günlük özetini korur, tekrarı sayılmaz
 *   PM-03  form olayına özet sonradan da (güncellemeyle) yazılamaz; diğer olay türlerinin özeti değişmez
 *   PM-04  denetim: adı olmayan üyenin ve davetin etiketinde e-posta maskeli (maskEmail ile aynı biçim); kimlikler yerinde
 *   PM-05  denetim: e-posta olmayan etiket birebir; 200 karakter sınırındaki etiket kaydı bozmaz; adı olan üye adıyla görünür
 *   PM-06  tek seferlik silme (03 ile aynı ifade): eski form / randevu özetleri boşalır, olay sayısı ve diğer türler aynı kalır
 *
 * Her test tek bir işlemde çalışır ve geri alınır (iz bırakmaz). PM uygulanmamış veritabanında atlanır; CI'da atlanmaz, hata verir.
 */
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { maskEmail } from '../../src/lib/format.ts';

const dbUrl = process.env.DB_URL;
const local = !!dbUrl && /^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl);
if (process.env.CI && !local) throw new Error('CI: DB_URL yerel değil ya da tanımlı değil (PM)');
let skip = local ? false : 'DB_URL yerel değil ya da tanımlı değil';

async function psql(sql) {
  const child = promisify(execFile)('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 24 });
  child.child.stdin.end(sql);
  return (await child).stdout.trim();
}
const ORG = 'a0000000-0000-4000-8000-0000000d0005';
const PROP = 'a0000000-0000-4000-8000-0000000d0006';
const NAMELESS = 'a0000000-0000-4000-8000-0000000d0007';
const NAMED = 'a0000000-0000-4000-8000-0000000d0008';
const IP = 'ab12'.repeat(12);
const DAILY = 'cd34'.repeat(12);
/** Ofis, yayındaki ilan ve iki üye hesabı kurar, gövdeyi çalıştırır, geri alır. Son satırdaki JSON'u döndürür. */
async function run(body) {
  const out = await psql(`begin;
    insert into auth.users (id, email, aud, role) values ('${NAMELESS}', 'adsiz.uye@ornek.test', 'authenticated', 'authenticated'), ('${NAMED}', 'adli.uye@ornek.test', 'authenticated', 'authenticated');
    insert into public.profiles (id, full_name) values ('${NAMELESS}', ''), ('${NAMED}', 'Sentetik Üye') on conflict (id) do update set full_name = excluded.full_name;
    insert into public.organizations (id, slug, name, reference_prefix, status) values ('${ORG}', 'pm-test-ofis', 'PM Test', 'PMT', 'active');
    insert into public.properties (id, organization_id, slug, title, description, reference_no, listing_type, category, property_type_id, status, price, currency, city_id, district_id, gross_m2, net_m2, room_count, living_room_count, published_at)
      select '${PROP}', '${ORG}', 'pm-test-ilan', 'PM test ilanı', 'Sentetik ilan açıklaması; gerçek bir kayıt değildir.', 'PMT-2027-0001', 'sale', 'konut', 1, 'draft', 3000000, 'TRY', d.city_id, d.id, 120, 100, 3, 1, now()
        from public.districts d order by d.id limit 1;
    set local session_replication_role = replica;
    update public.properties set status = 'published' where id = '${PROP}';
    set local session_replication_role = origin;
    ${body}
    rollback;`);
  return JSON.parse(out.split('\n').at(-1));
}
const form = (args = '') =>
  `perform public.submit_lead(p_org => '${ORG}', p_full_name => 'Sentetik Ziyaretçi', p_phone => '0555 000 91 01', p_email => null, p_source => 'website', p_intent => null,
     p_message => 'Sentetik', p_property_id => '${PROP}', p_details => '{}'::jsonb, p_kvkk_consent => true, p_ip_hash => '${IP}', p_user_agent => 'pm-test', p_appointment_at => ${args || 'null'});`;
const doBlock = (sql) => `do $t$ begin ${sql} end $t$;`;
const EVENTS = `(select coalesce(jsonb_object_agg(event_type, h), '{}') from (select event_type, jsonb_agg(session_hash) h from public.property_events where property_id = '${PROP}' group by 1) e)`;
const AUDIT = (action) => `(select coalesce(jsonb_agg(jsonb_build_object('actor', actor_label, 'actor_id', actor_id, 'target', target_label, 'target_id', target_id) order by id), '[]') from public.audit_logs where organization_id = '${ORG}' and action = '${action}')`;

before(async () => {
  if (skip) return;
  if ((await psql("select count(*) from pg_trigger where tgname in ('property_events_contact_hash_drop', 'audit_logs_email_mask');")) !== '2') {
    if (process.env.CI) throw new Error('CI: PM bekleyen migration (20270614000005_privacy_minimize) uygulanmamış');
    skip = 'PM bekleyen migration bu veritabanında uygulanmamış (supabase/pending)';
  }
});

describe('PM KVKK veri azaltma', () => {
  test('PM-01 form ve randevu olayında IP özeti yok; olay, sayaç ve hız sınırı özeti yerinde', async (t) => {
    if (skip) return t.skip(skip);
    const r = await run(`${doBlock(form() + form("now() + interval '2 days'"))}
      select jsonb_build_object('events', ${EVENTS}, 'leads', (select jsonb_agg(ip_hash) from public.leads where organization_id = '${ORG}'),
        'count', (select contact_form_count from public.property_stats where property_id = '${PROP}'));`);
    assert.deepEqual(r.events, { contact_form: [null], appointment_request: [null] });
    assert.deepEqual(r.leads, [IP, IP]);
    assert.equal(r.count, 2);
  });

  test('PM-02 kötüye kullanım sınırları aynen çalışır', async (t) => {
    if (skip) return t.skip(skip);
    const r = await run(`create temp table pm_r (m text) on commit drop;
      ${doBlock(form() + form() + form())}
      do $t$ begin ${form()} insert into pm_r values ('kabul'); exception when others then insert into pm_r values (sqlerrm); end $t$;
      ${doBlock(`perform public.track_event('${PROP}', 'view', '${DAILY}'); perform public.track_event('${PROP}', 'view', '${DAILY}');`)}
      select jsonb_build_object('fourth', (select m from pm_r), 'events', ${EVENTS});`);
    assert.equal(r.fourth, 'rate_limited');
    assert.deepEqual(r.events, { contact_form: [null, null, null], view: [DAILY] }, 'görüntülenme bir kez sayıldı ve günlük özeti korundu');
  });

  test('PM-03 özet güncellemeyle de yazılamaz; diğer olay türleri değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const r = await run(`insert into public.property_events (property_id, event_type, session_hash) values ('${PROP}', 'contact_form', '${IP}'), ('${PROP}', 'phone_click', '${DAILY}');
      update public.property_events set session_hash = '${DAILY}' where property_id = '${PROP}';
      select jsonb_build_object('events', ${EVENTS});`);
    assert.deepEqual(r.events, { contact_form: [null], phone_click: [DAILY] });
  });

  test('PM-04 denetim etiketinde e-posta maskeli; kimlikler yerinde', async (t) => {
    if (skip) return t.skip(skip);
    const r = await run(`select set_config('request.jwt.claims', '{"sub":"${NAMELESS}","role":"authenticated"}', true);
      select public.write_audit('${ORG}', 'invitation.created', 'user', '${NAMED}', 'davetli.kisi@ornek.test');
      insert into public.audit_logs (organization_id, action, target_label) values ('${ORG}', 'invitation.member_sent', 'x@y.test, iki.kisi@alt.ornek.test'),
        ('${ORG}', 'invitation.member_sent', 'bir@ornek.test,iki@ornek.test'), ('${ORG}', 'invitation.member_sent', 'oda x@y ve a%40ornek.test');
      select jsonb_build_object('created', ${AUDIT('invitation.created')}, 'sent', ${AUDIT('invitation.member_sent')});`);
    assert.deepEqual(r.created, [{ actor: maskEmail('adsiz.uye@ornek.test'), actor_id: NAMELESS, target: maskEmail('davetli.kisi@ornek.test'), target_id: NAMED }]);
    assert.equal(r.created[0].target, 'd***@ornek.test');
    assert.equal(r.sent[0].target, 'x***@y.test, i***@alt.ornek.test');
    assert.doesNotMatch(r.sent[1].target, /bir@|iki@/, 'boşluksuz listede ikinci adres de maskeli');
    assert.equal(r.sent[2].target, 'oda x@y ve a%40ornek.test', 'alan adında nokta yok / kodlanmış: değişmez (bilinen sınır)');
  });

  test('PM-05 e-posta olmayan etiket birebir; uzun etiket kaydı bozmaz; adı olan üye adıyla', async (t) => {
    if (skip) return t.skip(skip);
    const r = await run(`select set_config('request.jwt.claims', '{"sub":"${NAMED}","role":"authenticated"}', true);
      select public.write_audit('${ORG}', 'pm.plain', 'property', '1', '3+1 daire @ Çankaya · 5.000.000 TL');
      select public.write_audit('${ORG}', 'pm.plain', 'property', '2', null);
      select public.write_audit('${ORG}', 'pm.long', 'user', '3', repeat('ğ', 189) || ' a@ornek.te');
      select jsonb_build_object('plain', ${AUDIT('pm.plain')}, 'long', ${AUDIT('pm.long')});`);
    assert.deepEqual(r.plain.map((x) => [x.actor, x.target]), [['Sentetik Üye', '3+1 daire @ Çankaya · 5.000.000 TL'], ['Sentetik Üye', null]]);
    assert.equal(r.long[0].target.length, 200);
    assert.ok(!r.long[0].target.includes('a@ornek') && r.long[0].target.includes('a***@'));
  });
  test('PM-06 mevcut satırlarda tek seferlik silme', async (t) => {
    if (skip) return t.skip(skip);
    const sql = readFileSync(new URL('../../supabase/pending/20270614000005_privacy_minimize.sql', import.meta.url), 'utf8');
    const cleanup = sql.match(/^update public\.property_events set session_hash = null[\s\S]*?;$/m)[0];
    const r = await run(`alter table public.property_events disable trigger property_events_contact_hash_drop;
      insert into public.property_events (property_id, event_type, session_hash)
        values ('${PROP}', 'contact_form', '${IP}'), ('${PROP}', 'contact_form', null), ('${PROP}', 'appointment_request', '${IP}'), ('${PROP}', 'view', '${DAILY}');
      alter table public.property_events enable trigger property_events_contact_hash_drop;
      create temp table pm_b on commit drop as select ${EVENTS} as e;
      ${cleanup}
      select jsonb_build_object('before', (select e from pm_b), 'after', ${EVENTS});`);
    assert.deepEqual(r.before.appointment_request, [IP], 'eski kayıt özet taşıyordu (ön koşul)');
    assert.deepEqual(r.after, { contact_form: [null, null], appointment_request: [null], view: [DAILY] });
  });
});
