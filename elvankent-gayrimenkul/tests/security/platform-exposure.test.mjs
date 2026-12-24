/**
 * Platform bilgisi ve marka deposu (supabase/pending/20270615000004_platform_exposure.sql). Runbook: supabase/ops/platform_exposure/README.md
 *
 *   PB-01  org_plan: ziyaretçi ve başka ofis yalnız özellik bayraklarını görür; üye, süper yönetici ve sunucu tam satırı görür
 *   PB-02  kotalar gevşemedi: ilan ve üye sınırı uygulanır; üye olmayan oturumun tetiklediği yazmada da gerçek sınır okunur
 *   PB-03  platform_record_payment_event oturumla (süper yönetici dahil) çağrılamaz; sunucu çağırır
 *   PB-04  site taslağı: iki adımlı doğrulaması tamamlanmamış oturum okuyamaz; tamamlayan ve doğrulama kurmamış üye okur
 *   PB-05  marka deposu: yalnız uygulamanın yol kalıbı; başka ofis, taşıma ve 200 dosya üstü reddedilir
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { anon, denied, errText, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('pb');
const PLAN = `pb_${W.run}`;
let A;
let B;
const plan = async (c, org) => ok(await c.rpc('org_plan', { p_org: org }))[0];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const good = (org, kind = 'logo') => `organizations/${org}/branding/${kind}-${randomBytes(8).toString('hex')}-200x80.png`;
const superAdmin = async () => {
  const sa = await W.user('super');
  ok(await service.from('profiles').update({ is_super_admin: true }).eq('id', sa.id));
  await elevateToAal2(sa.client, 'pb');
  return sa;
};

before(async () => {
  if (missing) return;
  await W.start();
  A = await W.org('a', { sahip: 'owner', d: 'agent' }, { status: 'past_due', renewal_at: new Date(Date.now() - 86_400_000).toISOString() });
  B = await W.org('b', { sahip: 'owner' });
  for (const o of [A, B]) ok(await service.from('site_configs').upsert({ organization_id: o.id, draft: { gizli: 'taslak' } }, { onConflict: 'organization_id' }));
});
after(async () => {
  if (missing) return;
  for (const o of [A, B]) {
    if (!o) continue;
    const dir = `organizations/${o.id}/branding`;
    const files = (await service.storage.from('branding').list(dir, { limit: 1000 })).data ?? [];
    if (files.length) await service.storage.from('branding').remove(files.map((f) => `${dir}/${f.name}`));
  }
  await W.stop();
  psql(`delete from public.plans where id = '${PLAN}'`);
});
const it = (name, fn) => test(name, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('Platform bilgisi ve marka deposu (20270615000004)', { concurrency: false }, () => {
  it('PB-01 org_plan görünürlüğü', async () => {
    const full = await plan(service, A.id);
    assert.deepEqual([full.plan_id, full.subscription_status], ['profesyonel', 'past_due']);
    const masked = { ...full, plan_id: null, subscription_status: null, max_users: 0, max_properties: 0, max_storage_mb: 0 };
    assert.deepEqual(await plan(anon, A.id), masked, 'ziyaretçi');
    assert.deepEqual(await plan(B.u.sahip.client, A.id), masked, 'başka ofis');
    for (const u of ['sahip', 'd']) assert.deepEqual(await plan(A.u[u].client, A.id), full, u);
    assert.deepEqual(await plan((await superAdmin()).client, A.id), full, 'süper yönetici');
    assert.equal(ok(await A.u.sahip.client.rpc('session_context')).plan.plan_id, 'profesyonel', 'panel bağlamı');
    assert.equal(ok(await A.u.sahip.client.rpc('org_usage', { p_org: A.id })).limits.users, full.max_users);
  });

  it('PB-02 kotalar', async () => {
    psql(`insert into public.plans (id, name, max_users, max_properties, max_storage_mb, sort_order) values ('${PLAN}', 'Sınama', 2, 1, 1, 999)`);
    const O = await W.org('kota', { sahip: 'owner', d: 'agent' }, { plan_id: PLAN });
    const type = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
    const add = () => O.u.sahip.client.from('properties').insert({ organization_id: O.id, title: 'Kota sınaması', listing_type: 'sale', property_type_id: type.id, category: 'konut', slug: '', reference_no: '', status: 'draft' }).select('id');
    ok(await add());
    assert.match(errText(await add()), /plan_limit_properties/, 'ilan sınırı');
    const extra = await W.user('fazla');
    assert.match(errText(await service.from('organization_members').insert({ organization_id: O.id, user_id: extra.id, role: 'agent', status: 'active' })), /plan_limit_users/, 'üye sınırı');
    // Ofise üye olmayan oturumun başlattığı yazma: tetikleyici içindeki kota denetimi gerçek sınırı okur (null ya da 0 değil)
    const seen = psql(`begin;
      create function public.pb_probe() returns trigger language plpgsql security definer set search_path = '' as $f$
        begin raise exception 'sinir=%', (select max_users from public.org_plan('${O.id}')); end $f$;
      create trigger pb_probe before update on public.profiles for each row execute function public.pb_probe();
      set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${extra.id}","role":"authenticated"}', true);
      do $x$ begin update public.profiles set full_name = 'x' where id = '${extra.id}'; exception when raise_exception then perform set_config('pb.r', sqlerrm, true); end $x$;
      select current_setting('pb.r', true); rollback;`);
    assert.match(seen, /sinir=2/);
    assert.deepEqual([(await plan(extra.client, O.id)).max_users, (await plan(O.u.d.client, O.id)).max_users], [0, 2], 'yabancıya 0 (null sınırsız demektir)');
  });

  it('PB-03 eski ödeme kaydı fonksiyonu', async () => {
    const args = { p_org: B.id, p_provider: 'test', p_event_id: PLAN, p_status: 'succeeded', p_period_end: new Date(Date.now() + 390 * 86_400_000).toISOString() };
    const sa = await superAdmin();
    for (const c of [anon, B.u.sahip.client, sa.client]) assert.match(errText(await c.rpc('platform_record_payment_event', args)), /permission denied/);
    assert.equal(ok(await service.from('subscriptions').select('renewal_at').eq('organization_id', B.id).single()).renewal_at, null, 'dönem uzamadı');
    assert.equal(ok(await service.rpc('platform_record_payment_event', { ...args, p_status: 'pending', p_period_end: null })), 'recorded');
  });

  it('PB-04 site taslağı', async () => {
    const read = (c) => c.from('site_configs').select('draft').eq('organization_id', A.id);
    assert.deepEqual(ok(await read(A.u.sahip.client)), [{ draft: { gizli: 'taslak' } }], 'doğrulama kurmamış üye okur');
    assert.ok(denied(await read(anon)));
    assert.ok(denied(await read(B.u.sahip.client)));
    const as = (aal) => psql(`begin; insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, secret) values ('${randomUUID()}', '${A.u.sahip.id}', 'totp', 'verified', now(), now(), 'x');
      set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${A.u.sahip.id}","role":"authenticated","aal":"${aal}"}', true);
      select 'n=' || count(*) from public.site_configs where organization_id = '${A.id}'; rollback;`);
    assert.match(as('aal1'), /n=0/, 'yalnız şifreyle açılmış oturum');
    assert.match(as('aal2'), /n=1/, 'doğrulamayı tamamlayan oturum');
    assert.equal(ok(await anon.rpc('public_site_config', { p_org: A.id })).length, 1, 'yayındaki site etkilenmez');
  });

  it('PB-05 marka deposu', async () => {
    const put = (c, path) => c.storage.from('branding').upload(path, PNG, { contentType: 'image/png' });
    const own = A.u.sahip.client;
    const hex = 'a'.repeat(16);
    const paths = ['logo', 'logo_mobile', 'favicon', 'hero', 'og'].map((k) => good(A.id, k));
    for (const p of paths) assert.ifError((await put(own, p)).error);
    for (const p of ['serbest/dosya.png', 'dosya.png', 'branding/logo.png', `branding/baska-${hex}-1x1.png`, `branding/logo-${hex}-1x1.webp`, `branding/alt/logo-${hex}-1x1.png`]) {
      assert.ok((await put(own, `organizations/${A.id}/${p}`)).error, `kabul edildi: ${p}`);
    }
    assert.ok((await put(A.u.d.client, good(A.id))).error, 'yetkisiz danışman');
    assert.ok((await put(own, good(B.id))).error, 'başka ofis');
    assert.ok((await own.storage.from('branding').move(paths[0], `organizations/${A.id}/serbest/x.png`)).error, 'kalıp dışına taşıma');
    psql(`insert into storage.objects (bucket_id, name) select 'branding', 'organizations/${A.id}/branding/dolgu-' || i from generate_series(1, 194) i`);
    assert.ifError((await put(own, good(A.id))).error); // 200.
    assert.ok((await put(own, good(A.id))).error, '201. dosya');
    assert.ifError((await put(B.u.sahip.client, good(B.id))).error); // sınır ofis başınadır
    assert.ifError((await own.storage.from('branding').remove([paths[1]])).error);
    assert.ifError((await put(own, good(A.id))).error, 'silince yer açılır');
  });
});
