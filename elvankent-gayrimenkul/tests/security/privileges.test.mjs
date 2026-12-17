// G-5 — İstemci rollerinde gereksiz tablo ve sıra yetkisi kalmaz (supabase/pending/20270329000001_privilege_cleanup.sql)
// Katalog denetimi bağımsız sorguyla (psql) yapılır; public.privilege_audit() ile aynı sonucu verdiği ve bir ihlali
// gerçekten yakaladığı ayrıca sınanır. Yeni tablo ekleyen her migration bu dosyadan geçmelidir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; yetki testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = !url || !anonKey || !serviceKey || !dbUrl;
if (process.env.CI && missing) throw new Error('CI: yetki testleri için Supabase anahtarları ve DB_URL gerekli (sessizce atlanmaz)');
let skip = missing ? 'Supabase anahtarları ya da DB_URL tanımlı değil' : false;

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const rows = (sql) => psql(sql).split('\n').filter(Boolean);
const RUN = randomBytes(3).toString('hex');
const users = [];
let member;

const errText = (r) => (r.error ? `${r.error.message} ${r.error.code ?? ''}` : '');
// Yalnız YETKİ reddi: RLS ihlali de 42501 taşır, o yüzden iletiye bakılır ("permission denied for table …")
const denied = (r) => Boolean(r.error) && /permission denied for (table|sequence|relation)/.test(errText(r));

before(async () => {
  if (skip) return;
  const probe = await service.rpc('privilege_audit');
  if (probe.error) {
    if (process.env.CI) throw new Error(`CI: yetki temizliği migration'ı (PC) uygulanmamış: ${probe.error.message}`);
    // Yerelde migration yoksa katalog testleri yine çalışır ve BAŞARISIZ olur (açığın kanıtı); fonksiyon testleri atlanır
  }
  const email = `pv-${RUN}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: `Pv-${RUN}-9z!Aa`, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  member = createClient(url, anonKey, opts);
  assert.ifError((await member.auth.signInWithPassword({ email, password: `Pv-${RUN}-9z!Aa` })).error);
});

after(async () => {
  if (missing) return;
  for (const id of users) await service.auth.admin.deleteUser(id);
  await service.from('platform_leads').delete().like('email', `pv-${RUN}-%@example.test`);
});

describe('G-5 istemci rollerinde gereksiz yetki yok', { concurrency: false }, () => {
  test('PV-01 hiçbir tabloda anon / authenticated için TRUNCATE, REFERENCES ya da TRIGGER yok', (t) => {
    if (skip) return t.skip(skip);
    const bad = rows(
      `select r.rol || ' ' || c.relname || ' ' || pr.priv from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv)
        where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
          and (has_table_privilege(r.rol, c.oid, pr.priv) or (pr.priv = 'REFERENCES' and has_any_column_privilege(r.rol, c.oid, 'REFERENCES'))) order by 1;`,
    );
    assert.deepEqual(bad, [], `gereksiz yetki: ${bad.slice(0, 8).join(' · ')}${bad.length > 8 ? ` … (+${bad.length - 8})` : ''}`);
  });

  test('PV-02 ziyaretçinin platform_leads ve platform_settings üzerinde hiçbir yetkisi yok (tablo ve sütun düzeyi)', (t) => {
    if (skip) return t.skip(skip);
    const bad = rows(
      `select c.relname || ' ' || pr.priv from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) pr(priv)
        where n.nspname = 'public' and c.relname in ('platform_leads', 'platform_settings')
          and (has_table_privilege('anon', c.oid, pr.priv)
               or (pr.priv in ('SELECT', 'INSERT', 'UPDATE') and has_any_column_privilege('anon', c.oid, pr.priv))) order by 1;`,
    );
    assert.deepEqual(bad, []);
  });

  test('PV-03 oturum açmış kullanıcı platform_leads tablosuna satır ekleyemez / silemez; yönetici okuma ve güncelleme yetkisi durur', (t) => {
    if (skip) return t.skip(skip);
    const got = rows(
      `select c.relname || ' ' || pr.priv from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) pr(priv)
        where n.nspname = 'public' and c.relname in ('platform_leads', 'platform_settings') and has_table_privilege('authenticated', c.oid, pr.priv) order by 1;`,
    );
    assert.deepEqual(got, ['platform_leads SELECT', 'platform_leads UPDATE', 'platform_settings SELECT', 'platform_settings UPDATE']);
  });

  test('PV-04 ziyaretçinin hiçbir sıra (sequence) üzerinde yetkisi yok', (t) => {
    if (skip) return t.skip(skip);
    const bad = rows(
      `select c.relname || ' ' || pr.priv from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) pr(priv)
        where n.nspname = 'public' and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, pr.priv) order by 1;`,
    );
    assert.deepEqual(bad, [], `ziyaretçi sıra yetkisi: ${bad.slice(0, 6).join(' · ')}`);
  });

  test('PV-05 privilege_audit(): boş döner, yalnız sunucu çağırır ve eklenen bir ihlali yakalar', async (t) => {
    if (skip) return t.skip(skip);
    const r = await service.rpc('privilege_audit');
    if (r.error) return t.skip('PC uygulanmamış (privilege_audit yok)');
    assert.deepEqual(r.data, [], JSON.stringify(r.data.slice(0, 5)));
    for (const c of [anon, member]) assert.ok((await c.rpc('privilege_audit')).error, 'istemci çağıramaz');
    // Boş sonuç anlamlı mı: aynı işlemde dört kuralın her biri için bir ihlal eklenir, denetim hepsini görür, işlem geri alınır
    const seen = psql(`begin;
      grant truncate on table public.customers to authenticated;
      grant references on table public.properties to anon;
      grant select (id) on table public.platform_settings to anon;
      grant delete on table public.platform_leads to authenticated;
      grant usage on sequence public.audit_logs_id_seq to anon;
      grant references (id) on table public.leads to authenticated;
      select string_agg(rol || ' ' || nesne || ' ' || yetki, ' | ' order by rol, nesne, yetki) from public.privilege_audit();
      rollback;`);
    for (const expected of [
      'authenticated customers TRUNCATE',
      'anon properties REFERENCES',
      'anon platform_settings SELECT',
      'authenticated platform_leads DELETE',
      'anon audit_logs_id_seq SEQUENCE USAGE',
      'authenticated leads REFERENCES',
    ])
      assert.ok(seen.includes(expected), `${expected} yakalanmadı: ${seen}`);
    assert.deepEqual((await service.rpc('privilege_audit')).data, [], 'işlem geri alındı');
  });

  test('PV-06 ziyaretçi ve üye istemcisi platform tablolarına doğrudan yazamaz / okuyamaz', async (t) => {
    if (skip) return t.skip(skip);
    const lead = { kind: 'info', full_name: 'Deneme Pv', email: `pv-${RUN}-x@example.test`, kvkk_consent: true };
    assert.ok(denied(await anon.from('platform_leads').insert(lead)), 'ziyaretçi ekleme: yetki yok');
    assert.ok(denied(await anon.from('platform_leads').select('id').limit(1)), 'ziyaretçi okuma: yetki yok');
    assert.ok(denied(await anon.from('platform_leads').delete().eq('email', lead.email)), 'ziyaretçi silme: yetki yok');
    assert.ok(denied(await anon.from('platform_settings').update({ tagline: 'x' }).eq('id', true)), 'ziyaretçi ayar güncelleme: yetki yok');
    assert.ok(denied(await anon.from('platform_settings').select('id').limit(1)), 'ziyaretçi ayar okuma: yetki yok');
    assert.ok(denied(await member.from('platform_leads').insert(lead)), 'üye ekleme: yetki yok');
    assert.ok(denied(await member.from('platform_leads').delete().eq('email', lead.email)), 'üye silme: yetki yok');
    // Platform yöneticisi olmayan üye: okuma yetkisi var ama politika satır vermez; ayar güncellemesi satır değiştirmez
    assert.deepEqual((await member.from('platform_leads').select('id')).data, []);
    assert.deepEqual((await member.from('platform_settings').update({ tagline: 'x' }).eq('id', true).select('id')).data, []);
    assert.equal(Number(psql(`select count(*) from public.platform_leads where email = '${lead.email}';`)), 0);
  });

  test('PV-07 ziyaretçi yolları çalışmaya devam eder: KARAYS talep formu (sunucu) ve kurumsal profil', async (t) => {
    if (skip) return t.skip(skip);
    const email = `pv-${RUN}-form@example.test`;
    const r = await service.rpc('submit_platform_lead', {
      p_kind: 'info',
      p_full_name: 'Deneme Pv Form',
      p_email: email,
      p_phone: '',
      p_company: '',
      p_city: '',
      p_message: 'yetki temizliği sonrası form',
      p_kvkk_consent: true,
      p_ip_hash: `pv-${RUN}`,
      p_user_agent: 'pv-test',
    });
    assert.ifError(r.error);
    assert.equal((await service.from('platform_leads').select('id').eq('email', email)).data.length, 1, 'talep kaydedildi');
    const p = await anon.rpc('public_platform_profile');
    assert.ifError(p.error);
    const profile = Array.isArray(p.data) ? p.data[0] : p.data;
    assert.ok(profile && typeof profile === 'object' && Object.keys(profile).length > 0, 'kurumsal profil ziyaretçiye dönüyor');
    // Ziyaretçi herkese açık ilanları okumaya devam eder (yetki ve politika duruyor)
    assert.ifError((await anon.from('properties').select('id').limit(1)).error);
    assert.ifError((await anon.from('cities').select('id').limit(1)).error);
  });
});
