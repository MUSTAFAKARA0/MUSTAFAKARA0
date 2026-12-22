// M-01 · Sosyal bağlantı şeması (supabase/pending/20270614000002_social_url_scheme.sql).
// Gerçek (yerel) Supabase'e karşı çalışır; kendi geçici ofislerini ve kullanıcılarını oluşturur, sonunda SİLER.
//
//   SU-01  settings.manage yetkili sahip, formu atlayıp taslak + yayın fonksiyonlarıyla "javascript:" yazamaz; canlı değer değişmez
//   SU-02  data:, vbscript:, // ve şemasız değerler her sosyal sütunda reddedilir; https ve boşaltma yayınlanır
//   SU-03  ofis sahibi doğrudan veri API'siyle (PATCH organization_settings) sosyal bağlantı yazamaz (mevcut yayın kuralı
//          brand_requires_publish ya da yeni kural). Yalnız yeni tetikleyicinin koruduğu doğrudan yol SU-04'tedir (service_role:
//          auth.uid() yok, organization_settings_guard atlanır). Süper yönetici ofis üyesi olmadığından RLS ile zaten yazamaz;
//          onun yolu taslak + yayındır (SU-01 ile aynı site_apply_brand)
//   SU-04  service_role (sistem yolu) da zararlı şema yazamaz (ekleme ve güncelleme)
//   SU-05  mevcut eski değer bozulmaz: ilgisiz yayın sürer, değer https ile değiştirilebilir
//   SU-06  kiracı yalıtımı: A ofisinin sahibi B ofisinin taslağına / yayınına dokunamaz; tetikleyici fonksiyonu RPC olarak çağrılamaz
//
// SU uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('su');
const { service, errText } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (SU-05 eski değer psql ile kurulur)');
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();

const SOCIAL = ['instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url'];
let A;
let B;

const live = async (org, col) => (await service.from('organization_settings').select(col).eq('organization_id', org).single()).data[col];
const draft = (client, org, value) => client.rpc('site_save_draft', { p_org: org, p_section: 'brand', p_value: value });
const publish = (client, org, note = 'su') => client.rpc('site_publish', { p_org: org, p_note: note });
/** Taslağa yaz ve yayınla; ilk hata döner (taslak kaydı veritabanında doğrulanmaz, yayın doğrulanır) */
async function saveAndPublish(client, org, value) {
  const d = await draft(client, org, value);
  if (d.error) return d;
  return publish(client, org);
}
/** Reddedilen yayından sonra taslaktaki zararlı alanı temizler (sonraki testler etkilenmesin) */
const clearDraft = (client, org) => draft(client, org, {});

before(async () => {
  if (skip) return;
  A = await fx.makeOrg('a', { owner: 'owner' });
  B = await fx.makeOrg('b', { owner: 'owner' });
  // SU uygulanmış mı: sistem yolu zararlı şema yazabiliyorsa uygulanmamıştır (deneme geri alınır)
  const probe = await service.from('organization_settings').update({ tiktok_url: 'javascript:void(0)' }).eq('organization_id', A.id).select('tiktok_url');
  if (!probe.error) {
    await service.from('organization_settings').update({ tiktok_url: null }).eq('organization_id', A.id);
    if (process.env.CI) throw new Error('CI: M-01 bekleyen migration (SU) uygulanmamış');
    skip = 'M-01 bekleyen migration (SU) bu veritabanında uygulanmamış (supabase/pending)';
  }
});

after(async () => {
  if (!fx.missing) await fx.cleanup();
});

describe('SU kayıt yolları', { concurrency: false }, () => {
  test('SU-01 taslak + yayın fonksiyonlarıyla javascript: yazılamaz; canlı değer değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const c = A.u.owner.client;
    for (const v of ['javascript:alert(document.domain)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)']) {
      const r = await saveAndPublish(c, A.id, { instagram_url: v });
      assert.match(errText(r), /social_url_invalid/, v);
      assert.equal(await live(A.id, 'instagram_url'), null, `${v}: canlı değer değişmemeli`);
      assert.ifError((await clearDraft(c, A.id)).error);
    }
  });

  test('SU-02 data:, vbscript:, // ve şemasız değer her sütunda reddedilir; https ve boşaltma yayınlanır', async (t) => {
    if (skip) return t.skip(skip);
    const c = A.u.owner.client;
    const bad = ['data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)', '//evil.example/x', 'instagram.com/ofis', 'https://a b.example', 'ftp://example.com'];
    for (const [i, col] of SOCIAL.entries()) {
      const r = await saveAndPublish(c, A.id, { [col]: bad[i] });
      assert.match(errText(r), /social_url_invalid/, `${col}=${bad[i]}`);
      assert.equal(await live(A.id, col), null);
      assert.ifError((await clearDraft(c, A.id)).error);
    }
    const ok = Object.fromEntries(SOCIAL.map((col) => [col, `https://example.com/${col}`]));
    assert.ifError((await saveAndPublish(c, A.id, ok)).error);
    for (const col of SOCIAL) assert.equal(await live(A.id, col), `https://example.com/${col}`);
    assert.ifError((await saveAndPublish(c, A.id, { x_url: '' })).error, 'boşaltma serbest');
    assert.equal(await live(A.id, 'x_url'), null);
  });

  test("SU-03 doğrudan veri API'siyle sosyal bağlantı yazılamaz", async (t) => {
    if (skip) return t.skip(skip);
    const prev = await live(A.id, 'facebook_url');
    const r = await A.u.owner.client.from('organization_settings').update({ facebook_url: 'javascript:alert(1)' }).eq('organization_id', A.id).select('facebook_url');
    assert.match(errText(r), /brand_requires_publish|social_url_invalid/, 'doğrudan yazım reddedilmeli');
    assert.equal(await live(A.id, 'facebook_url'), prev);
  });

  test('SU-04 service_role da zararlı şema yazamaz (güncelleme ve ekleme)', async (t) => {
    if (skip) return t.skip(skip);
    const u = await service.from('organization_settings').update({ youtube_url: 'javascript:alert(1)' }).eq('organization_id', A.id).select('youtube_url');
    assert.match(errText(u), /social_url_invalid/);
    assert.equal(await live(A.id, 'youtube_url'), 'https://example.com/youtube_url');
    // B'nin ayar satırı zararlı değerle yeniden eklenemez (ekleme de sınanır)
    assert.ifError((await service.from('organization_settings').delete().eq('organization_id', B.id)).error);
    const ins = await service.from('organization_settings').insert({ organization_id: B.id, display_name: 'Deneme b', linkedin_url: 'data:text/html,x' });
    assert.match(errText(ins), /social_url_invalid/);
    assert.ifError((await service.from('organization_settings').insert({ organization_id: B.id, display_name: 'Deneme b', linkedin_url: 'https://linkedin.com/company/b' })).error);
  });

  test('SU-05 eski değer bozulmaz: ilgisiz yayın sürer; değer https ile değiştirilebilir', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl) return t.skip('DB_URL tanımlı değil');
    // Kural öncesinden kalmış olabilecek değer: tetikleyiciler yalnız bu işlemde kapalıyken yazılır
    psql(`begin; set local session_replication_role = replica;
      update public.organization_settings set tiktok_url = 'javascript:alert(1)', instagram_url = 'instagram.com/eski' where organization_id = '${A.id}';
      commit;`);
    const c = A.u.owner.client;
    assert.ifError((await saveAndPublish(c, A.id, { phone: '+90 312 444 44 44' })).error, 'ilgisiz yayın engellenmemeli');
    assert.equal(await live(A.id, 'phone'), '+90 312 444 44 44');
    assert.equal(await live(A.id, 'tiktok_url'), 'javascript:alert(1)', 'mevcut değer silinmez / değiştirilmez');
    assert.equal(await live(A.id, 'instagram_url'), 'instagram.com/eski');
    // Sistem yolunun ilgisiz güncellemesi de sürer
    assert.ifError((await service.from('organization_settings').update({ tagline: 'SU eski değer' }).eq('organization_id', A.id)).error);
    assert.ifError((await saveAndPublish(c, A.id, { tiktok_url: 'https://tiktok.com/@ofis', instagram_url: '' })).error);
    assert.equal(await live(A.id, 'tiktok_url'), 'https://tiktok.com/@ofis');
    assert.equal(await live(A.id, 'instagram_url'), null);
  });

  test("SU-06 kiracı yalıtımı: A sahibi B'nin taslağına ve yayınına dokunamaz; tetikleyici fonksiyonu çağrılamaz", async (t) => {
    if (skip) return t.skip(skip);
    const c = A.u.owner.client;
    const prev = await live(B.id, 'linkedin_url');
    assert.ok((await draft(c, B.id, { linkedin_url: 'https://evil.example/a' })).error, 'başka ofisin taslağı yazılmamalı');
    assert.ok((await publish(c, B.id)).error, 'başka ofis yayınlanmamalı');
    assert.equal(await live(B.id, 'linkedin_url'), prev);
    const upd = await c.from('organization_settings').update({ linkedin_url: 'https://evil.example/b' }).eq('organization_id', B.id).select('organization_id');
    assert.ok(upd.error || (upd.data ?? []).length === 0);
    assert.equal(await live(B.id, 'linkedin_url'), prev);
    assert.ok((await c.rpc('organization_settings_social_url_guard')).error, 'tetikleyici fonksiyonu istemciye açık olmamalı');
  });
});
