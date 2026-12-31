/**
 * CS · ofisten ayrılan tek çalışanı silen betik (scripts/calisan-sil.mjs), yerel veritabanında iki kurgusal ofisle.
 * Karşılaştırmalar betiğin kendi koduna dayanmaz.
 *
 *   CS-01  korumalar: eksik ya da uyuşmayan kimlik, tek sahip, hâlâ ekipte olan, başka ofise üye, başka ofiste izi olan, platform yöneticisi,
 *          ilişkisiz hesap; hiçbiri silinmez
 *   CS-02  kuru çalışma hiçbir şeyi değiştirmez; silinecekleri, kalacakları ve metinde adı geçen kaydı söyler; e-postayı açık yazmaz
 *   CS-03  yedek beyanı ya da tutanak olmadan silinmez
 *   CS-04  silme: hesap, ad, e-posta ve davet gider; ofisin ilanı, müşterisi, talebi, görevi, yazısı ve geçmişi durur; öteki ofisin hiçbir
 *          satırı değişmez; tutanakta ad ve e-posta yoktur; ikinci çalıştırma "hesap yok" der
 *   CS-06  ad tek sözcük ya da kısaysa metinlerde aranmadığını söyler; ad aranmışsa bu uyarı çıkmaz
 *   CS-05  silme öteki ofisin kaydına dokunacaksa bütün işlem geri alınır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, anahtarlar ve DB_URL tanımlı değil' : false;
const w = makeWorld('calisan');
const klasor = mkdtempSync(path.join(tmpdir(), 'calisan-sil-'));
const AD = `Ayrılan Kişi ${w.run}`;
let A;
let B;
let kayit;

const kos = (args) =>
  new Promise((resolve) => {
    execFile(process.execPath, [fileURLToPath(new URL('../../scripts/calisan-sil.mjs', import.meta.url)), ...args], { env: process.env, cwd: klasor, maxBuffer: 1 << 26 }, (e, stdout, stderr) => resolve({ kod: e ? e.code : 0, cikti: stdout + stderr }));
  });
const kimlikli = (o, k) => [`--kisa-ad=${o.slug}`, `--kimlik=${o.id}`, `--calisan=${k.id}`, `--eposta=${k.email}`];
const beyan = () => ['--yedek-no=yedek-1', `--yedek-tarihi=${new Date().toISOString()}`];
const tutanak = () => path.join(klasor, `${randomBytes(4).toString('hex')}.json`);
const sil = (o, k) => kos([...kimlikli(o, k), ...beyan(), `--tutanak=${tutanak()}`, '--gercekten-sil']);
const reddet = async (r, neden) => {
  const { kod, cikti } = await r;
  assert.equal(kod, 2, cikti);
  assert.match(cikti, neden);
};
const cikar = async (o, k) => ok(await service.from('organization_members').delete().eq('organization_id', o.id).eq('user_id', k.id));
const hesapVar = (k) => psql(`select count(*) from auth.users where id = '${k.id}'`) === '1';

/** public şemasındaki her tablonun, bir ofise ait satırlarının sıralı özeti */
function ofisOzeti(o) {
  const tablolar = psql(`select c.relname || ' ' || a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname in ('organization_id', 'org_id') and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`).split('\n').map((s) => s.split(' '));
  return psql(tablolar.map(([t, s]) => `select '${t}', count(*), md5(coalesce(string_agg(t::text, chr(10) order by t::text), '')) from public."${t}" t where t.${s} = '${o.id}'`).join(' union all '));
}
/** Bütün veritabanında (public) metin arar; bulunduğu tablolar */
const ara = (metin) =>
  psql(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`)
    .split('\n')
    .filter((t) => psql(`select exists (select 1 from public."${t}" t where position(lower('${metin}') in lower(t::text)) > 0)`) === 't');

before(async () => {
  if (skip) return;
  await w.start();
  A = await w.org('a', { sahip: 'owner', giden: 'agent', ortak: 'agent', izli: 'agent', duran: 'agent' });
  B = await w.org('b', { sahip: 'owner' });
  for (const o of [A, B]) o.slug = psql(`select slug from public.organizations where id = '${o.id}'`);
  A.u.yabanci = await w.user('yabanci');
  A.u.yonetici = await w.user('yonetici');
  const g = A.u.giden;
  kayit = Object.fromEntries(['ilan', 'cop', 'musteri', 'talep', 'gorev', 'davet'].map((k) => [k, randomUUID()]));
  psql(`
    begin;
    update public.profiles set full_name = '${AD}', phone = '0555 111 22 33' where id = '${g.id}';
    update public.profiles set is_super_admin = true where id = '${A.u.yonetici.id}';
    insert into public.properties (id, organization_id, title, description, listing_type, property_type_id, category, city_id, district_id, slug, reference_no, status, price, currency, created_by)
      select '${kayit.ilan}', '${A.id}', 'Kalan ilan', 'Ofiste kalacak ilanın açıklaması; silmeden sonra tek harfi değişmemeli.', 'sale', t.id, t.category, d.city_id, d.id, 'ilan-${kayit.ilan.slice(0, 8)}', '', 'published', 4500000, 'TRY', '${g.id}'
        from (select * from public.property_types where category = 'konut' order by id limit 1) t, (select * from public.districts order by id limit 1) d;
    insert into public.properties (id, organization_id, title, listing_type, property_type_id, category, city_id, district_id, slug, reference_no, status, created_by)
      select '${kayit.cop}', organization_id, 'Çöpteki ilan', listing_type, property_type_id, category, city_id, district_id, 'ilan-${kayit.cop.slice(0, 8)}', '', 'draft', '${g.id}' from public.properties where id = '${kayit.ilan}';
    update public.properties set deleted_at = now() where id = '${kayit.cop}';
    insert into public.customers (id, organization_id, full_name, phone, email, notes, source, assigned_to, created_by) values ('${kayit.musteri}', '${A.id}', 'Kalan Müşteri', '0555 444 33 22', 'kalan@example.test', 'not', 'manual', '${g.id}', '${g.id}');
    insert into public.leads (id, organization_id, customer_id, property_id, message, source, assigned_to) values ('${kayit.talep}', '${A.id}', '${kayit.musteri}', '${kayit.ilan}', 'talep', 'website', '${g.id}');
    insert into public.lead_activities (organization_id, lead_id, kind, body, created_by) values ('${A.id}', '${kayit.talep}', 'call', '${AD} müşteriyi aradı', '${g.id}');
    insert into public.tasks (id, organization_id, title, status, assigned_to, customer_id, created_by) values ('${kayit.gorev}', '${A.id}', 'Kalan görev', 'open', '${g.id}', '${kayit.musteri}', '${g.id}');
    insert into public.posts (organization_id, slug, title, body, author_id) values ('${A.id}', 'yazi', 'Kalan yazı', 'Gövde', '${g.id}');
    insert into public.organization_member_invites (id, organization_id, email, full_name, role, token_hash, status, expires_at, accepted_user_id, invited_by)
      values ('${kayit.davet}', '${A.id}', '${g.email}', '${AD}', 'agent', '${randomBytes(32).toString('hex')}', 'accepted', now() + interval '1 day', '${g.id}', '${A.u.sahip.id}');
    insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, target_label) values
      ('${A.id}', '${A.u.sahip.id}', 'Sahip', 'member_invite.sent', 'member_invite', '${kayit.davet}', '${g.email}'),
      ('${A.id}', '${g.id}', '${AD}', 'property.updated', 'property', '${kayit.ilan}', 'Kalan ilan'),
      (null, '${g.id}', '${AD}', 'auth.login_success', null, null, null);
    insert into public.customers (organization_id, full_name, phone, source, created_by) values ('${B.id}', 'Öteki Müşteri', '0555 222 11 00', 'manual', '${B.u.sahip.id}');
    commit;`);
  ok(await service.from('organization_members').insert({ organization_id: B.id, user_id: A.u.ortak.id, role: 'agent', status: 'active' }));
  // İzli: eskiden öteki ofiste de çalışmış
  ok(await service.from('organization_members').insert({ organization_id: B.id, user_id: A.u.izli.id, role: 'agent', status: 'active' }));
  await cikar(B, A.u.izli);
  for (const k of ['giden', 'ortak', 'izli']) await cikar(A, A.u[k]);
});
after(async () => {
  rmSync(klasor, { recursive: true, force: true });
  if (!skip) await w.stop();
});

describe('CS ayrılan çalışanı silme', { skip }, () => {
  test('CS-01 korumalar', async () => {
    const g = A.u.giden;
    await reddet(kos([`--kisa-ad=${A.slug}`, `--kimlik=${A.id}`, `--calisan=${g.id}`]), /--calisan=.* ve --eposta=.* birlikte gerekli/);
    await reddet(kos([`--calisan=${g.id}`, `--eposta=${g.email}`]), /--kisa-ad=.* ve --kimlik=.* birlikte gerekli/);
    await reddet(sil(A, { id: g.id, email: A.u.sahip.email }), /hesap kimliği ile e-posta aynı hesabı göstermiyor/);
    await reddet(sil({ slug: B.slug, id: A.id }, g), /kısa ad ile kimlik aynı ofisi göstermiyor/);
    await reddet(sil(A, { id: randomUUID(), email: g.email }), /bu kimlikte hesap yok/);
    await reddet(sil(A, A.u.sahip), /ofisin tek sahibi/);
    await reddet(sil(A, A.u.duran), /hâlâ ekipte/);
    await reddet(sil(A, A.u.ortak), /başka ofise üye/);
    await reddet(sil(A, A.u.izli), /başka ofisin kaydında izi var/);
    await reddet(sil(A, A.u.yonetici), /platform yöneticisi/);
    await reddet(sil(A, A.u.yabanci), /çıkarıldığına ilişkin işlem kaydı yok/);
    await reddet(sil(B, g), /başka ofisin kaydında izi var/);
    for (const k of Object.values(A.u)) assert.ok(hesapVar(k), k.email);
  });

  test('CS-02 kuru çalışma', async () => {
    const once = [ofisOzeti(A), ofisOzeti(B)];
    const { kod, cikti } = await kos([...kimlikli(A, A.u.giden), ...beyan(), `--tutanak=${path.join(klasor, 'kuru.json')}`]);
    assert.equal(kod, 0, cikti);
    for (const re of [/KURU ÇALIŞMA/, /organization_member_invites: 1/, /properties\.created_by: 2/, /customers\.assigned_to: 1/, /Üzerinde duran iş var/, /metnin içinde geçen[\s\S]*lead_activities: 1/, /Engel yok/]) assert.match(cikti, re);
    assert.doesNotMatch(cikti, /metinlerde aranmadı/);
    assert.equal(cikti.includes(A.u.giden.email), false);
    assert.equal(existsSync(path.join(klasor, 'kuru.json')), false);
    assert.deepEqual([ofisOzeti(A), ofisOzeti(B)], once);
    assert.ok(hesapVar(A.u.giden));
  });

  test('CS-03 yedek beyanı ve tutanak zorunlu', async () => {
    await reddet(kos([...kimlikli(A, A.u.giden), `--tutanak=${tutanak()}`, '--gercekten-sil']), /--yedek-no ve --yedek-tarihi gerekli/);
    await reddet(kos([...kimlikli(A, A.u.giden), ...beyan(), '--gercekten-sil']), /--tutanak=.* verilmedi/);
    assert.ok(hesapVar(A.u.giden));
  });

  test('CS-06 aranmayan ad bildirilir', async () => {
    const g = A.u.giden;
    const adYaz = (ad) => psql(`update public.profiles set full_name = '${ad}' where id = '${g.id}'`);
    try {
      for (const ad of ['Ayrılan', 'A B', '']) {
        adYaz(ad);
        const { kod, cikti } = await kos(kimlikli(A, g));
        assert.equal(kod, 0, cikti);
        assert.match(cikti, /metinlerde aranmadı; elle bakın/, `ad: "${ad}"`);
      }
    } finally {
      adYaz(AD);
    }
  });

  test('CS-05 öteki ofisin kaydı değişecekse işlem geri alınır', async () => {
    psql(`create function public.cs_sinama() returns trigger language plpgsql as $f$ begin update public.customers set notes = 'değişti' where organization_id = '${B.id}'; return old; end $f$;
      create trigger cs_sinama after delete on public.profiles for each row execute function public.cs_sinama();`);
    try {
      const once = [ofisOzeti(A), ofisOzeti(B)];
      await reddet(sil(A, A.u.giden), /silme başka kayıtları da değiştiriyordu: .*customers/);
      assert.deepEqual([ofisOzeti(A), ofisOzeti(B)], once);
      assert.ok(hesapVar(A.u.giden));
    } finally {
      psql('drop trigger cs_sinama on public.profiles; drop function public.cs_sinama();');
    }
  });

  test('CS-04 silme', async () => {
    const g = A.u.giden;
    const govde = () => [psql(`select title, description, price, status, updated_at from public.properties where organization_id = '${A.id}' order by id`), psql(`select full_name, phone, email, notes, updated_at from public.customers where id = '${kayit.musteri}'`), psql(`select message from public.leads where id = '${kayit.talep}'`), psql(`select title, status, version, updated_at from public.tasks where id = '${kayit.gorev}'`), psql(`select title, body from public.posts where organization_id = '${A.id}'`), psql(`select kind, body from public.lead_activities where lead_id = '${kayit.talep}' and kind = 'call'`)];
    const [once, oteki] = [govde(), ofisOzeti(B)];
    const dosya = tutanak();
    const { kod, cikti } = await kos([...kimlikli(A, g), ...beyan(), `--tutanak=${dosya}`, '--gercekten-sil']);
    assert.equal(kod, 0, cikti);

    assert.equal(hesapVar(g), false);
    assert.equal(psql(`select count(*) from public.profiles where id = '${g.id}'`), '0');
    assert.deepEqual(ara(g.email), [], 'e-posta hiçbir tabloda kalmaz');
    assert.deepEqual(ara(AD), ['lead_activities'], 'ad yalnız kuru çalışmanın bildirdiği serbest metinde kalır');
    assert.deepEqual(govde(), once, 'ofisin kayıtları durur');
    assert.equal(psql(`select string_agg(distinct coalesce(created_by::text, 'boş'), ',') from public.properties where organization_id = '${A.id}'`), 'boş', 'çöp kutusundaki ilan dâhil');
    assert.equal(psql(`select coalesce(assigned_to::text, 'boş') from public.customers where id = '${kayit.musteri}'`), 'boş');
    assert.equal(psql(`select actor_label from public.audit_logs where organization_id = '${A.id}' and action = 'property.updated' and target_label = 'Kalan ilan'`), 'Ayrılan çalışan');
    assert.equal(psql(`select target_label from public.audit_logs where organization_id = '${A.id}' and action = 'member.removed' and target_id = '${g.id}'`), 'Ayrılan çalışan');
    assert.equal(ofisOzeti(B), oteki, 'öteki ofis değişmez');

    const t = readFileSync(dosya, 'utf8');
    assert.equal(JSON.parse(t).durum, 'tamamlandı');
    assert.equal(t.includes(g.email) || t.includes(AD), false);
    await reddet(sil(A, g), /bu kimlikte hesap yok/);
    for (const k of ['sahip', 'duran', 'ortak', 'izli', 'yabanci', 'yonetici']) assert.ok(hesapVar(A.u[k]), k);
  });
});
