/**
 * Tekrarlayan görev (supabase/pending/20270625000001_task_repeat.sql) — yalnız yerel Supabase, sentetik veri.
 *
 *   TR-01  sıradaki son tarih: ay sonu, artık yıl, yıl dönümü, İstanbul gün sınırı, geçmişte kalan tekrarlar atlanır
 *   TR-02  kaydetme: alanlar, ayın günü, geçersiz değerler, tek seferlik görev değişmez, geçmişte metin yok
 *   TR-03  tamamlama: sıradaki TEK görev; çift tıklama ve yarışta kopya yok
 *   TR-04  yeniden açma: el değmemiş sıradaki geri alınır; değişmiş ya da tamamlanmışsa kalır, kopya oluşmaz
 *   TR-10  yeniden açma: sıradaki iptal edilmiş ya da tekrarı kaldırılmışsa tekrar sessizce bitmez, iki göreve de çıkmaz
 *   TR-05  bitiş tarihi ve iptal tekrarı durdurur
 *   TR-06  sorumlu üyelikten çıkmış, müşteri / talep / ilan silinmiş, randevu; müşteri silme ile yarış
 *   TR-07  kısıtlı abonelik, süresi biten paket, "yalnız site ve ilan" kipi
 *   TR-08  ofis ayrımı, rol ve doğrudan yazım
 *   TR-09  bildirimler: yeni sorumluya atama bildirimi, geri almada iz kalmaz, hatırlatma farkı korunur
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

const fx = crmFixture('tr');
const { service, save, setStatus, row, rejectedWith, settings } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let prev;

const DAY = 86_400_000;
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
const gun = (n = 0) => ymd.format(new Date(Date.now() + n * DAY));
const tumGun = (day) => ({ due_at: `${day}T00:00:00+03:00`, all_day: true });
const yerelGun = (iso) => ymd.format(new Date(iso));

async function ac(client, org, data) {
  const r = await save(client, { data: { organization_id: org, title: 'Kira hatırlat', ...data } });
  assert.ifError(r.error);
  return r.data.id;
}
const bitir = async (client, id, status = 'done') => setStatus(client, id, (await row(id)).version, status);
const gorevler = async (org) => (await service.from('tasks').select('*').eq('organization_id', org).order('created_at')).data;
const acik = async (org) => (await gorevler(org)).filter((t) => t.status === 'open');

before(async () => {
  if (skip) return;
  const probe = await service.from('tasks').select('repeat_rule').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: bekleyen migration (task_repeat) uygulanmamış');
    skip = 'bekleyen migration (task_repeat) bu veritabanında uygulanmamış';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single()).data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  await avoidIstanbulMidnight();
});
after(async () => {
  if (fx.missing) return;
  if (prev) await settings(prev);
  await fx.cleanup();
});

describe('TR tekrarlayan görev', () => {
  test('TR-01 sıradaki son tarih', async (t) => {
    if (skip) return t.skip(skip);
    // [açıklama, son tarih, tüm gün, tekrar, ayın günü, şimdi, beklenen (İstanbul)]
    const satirlar = [
      ['31 Ocak → 28 Şubat', '2027-01-31T00:00', true, 'monthly', 31, '2027-01-31T10:00', '2027-02-28T00:00'],
      ['28 Şubat (31) → 31 Mart', '2027-02-28T00:00', true, 'monthly', 31, '2027-02-28T10:00', '2027-03-31T00:00'],
      ['30 Ocak → 29 Şubat (artık yıl)', '2028-01-30T09:00', false, 'monthly', 30, '2028-01-30T10:00', '2028-02-29T09:00'],
      ['31 Aralık 23:30 → 31 Ocak', '2026-12-31T23:30', false, 'monthly', 31, '2026-12-31T22:00', '2027-01-31T23:30'],
      ['ayın 1’i 00:30 (UTC’de önceki ay)', '2027-03-01T00:30', false, 'monthly', 1, '2027-03-01T08:00', '2027-04-01T00:30'],
      ['günlük, beş gün gecikmiş: bugüne açılır', '2027-01-01T00:00', true, 'daily', null, '2027-01-06T10:00', '2027-01-06T00:00'],
      ['günlük saatli, bugünkü saat geçmiş: yarına', '2027-01-01T09:00', false, 'daily', null, '2027-01-06T10:00', '2027-01-07T09:00'],
      ['günlük saatli, bugünkü saat gelmemiş: bugüne', '2027-01-01T18:00', false, 'daily', null, '2027-01-06T10:00', '2027-01-06T18:00'],
      ['gece yarısından hemen sonra', '2027-01-01T00:30', false, 'daily', null, '2027-01-02T00:10', '2027-01-02T00:30'],
      ['haftalık, erken tamamlandı: son tarihten bir hafta sonra', '2027-01-08T00:00', true, 'weekly', null, '2027-01-06T10:00', '2027-01-15T00:00'],
      ['haftalık, iki hafta gecikmiş: haftanın günü korunur', '2027-01-01T00:00', true, 'weekly', null, '2027-01-16T10:00', '2027-01-22T00:00'],
      ['aylık, üç ay gecikmiş: kısa aya', '2026-10-31T00:00', true, 'monthly', 31, '2027-02-10T10:00', '2027-02-28T00:00'],
      ['aylık, bu ayın günü geçmiş: gelecek aya', '2026-10-05T00:00', true, 'monthly', 5, '2027-02-10T10:00', '2027-03-05T00:00'],
    ];
    for (const [ad, due, tum, kural, gunu, simdi, beklenen] of satirlar) {
      const r = await service.rpc('crm_task_next_due', { p_due: `${due}:00+03:00`, p_all_day: tum, p_rule: kural, p_day: gunu, p_now: `${simdi}:00+03:00` });
      assert.ifError(r.error);
      assert.equal(new Date(r.data).getTime(), new Date(`${beklenen}:00+03:00`).getTime(), `${ad}: ${r.data}`);
    }
  });

  test('TR-02 kaydetme ve doğrulama', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('kayit', { sahip: 'owner' });
    const O = o.u.sahip.client;
    const base = { organization_id: o.id, title: 'x' };
    for (const [ad, data] of [
      ['bilinmeyen kural', { ...tumGun(gun(1)), repeat_rule: 'yearly' }],
      ['son tarihsiz', { repeat_rule: 'daily' }],
      ['bitiş son tarihten önce', { ...tumGun(gun(3)), repeat_rule: 'daily', repeat_until: gun(2) }],
      ['bitiş biçimsiz', { ...tumGun(gun(3)), repeat_rule: 'daily', repeat_until: 'yarın' }],
      ...['infinity', 'tomorrow', '5000000-01-01', '2101-01-01', '20280101'].map((v) => [`bitiş ${v}`, { ...tumGun(gun(3)), repeat_rule: 'daily', repeat_until: v }]),
    ]) assert.ok(rejectedWith(await save(O, { data: { ...base, ...data } }), 'invalid_task'), ad);
    for (const alan of ['repeat_day', 'repeat_next']) assert.ok(rejectedWith(await save(O, { data: { ...base, [alan]: null } }), 'invalid_task'), alan);

    const id = await ac(O, o.id, { ...tumGun('2027-10-31'), repeat_rule: 'monthly', repeat_until: '2028-10-31' });
    let r = await row(id);
    assert.deepEqual([r.version, r.repeat_rule, r.repeat_until, r.repeat_day, r.repeat_next], [1, 'monthly', '2028-10-31', 31, null]);
    // Son tarih günü değişmeyen düzenleme ayın gününü korur; gün değişirse yeni gün geçerlidir
    assert.ifError((await service.from('tasks').update({ due_at: '2027-11-29T21:00:00Z' }).eq('id', id)).error);
    assert.ifError((await save(O, { id, version: 2, data: { due_at: '2027-11-30T15:00:00+03:00', all_day: false } })).error);
    assert.equal((await row(id)).repeat_day, 31, '30 Kasım, 31’den kısalmış');
    assert.ifError((await save(O, { id, version: 3, data: { due_at: '2027-12-05T15:00:00+03:00' } })).error);
    assert.equal((await row(id)).repeat_day, 5);
    // Son tarih kaldırılamaz; tekrar kaldırılınca diğer alanlar da boşalır
    assert.ok(rejectedWith(await save(O, { id, version: 4, data: { due_at: null } }), 'invalid_task'));
    assert.ifError((await save(O, { id, version: 4, data: { repeat_rule: null } })).error);
    r = await row(id);
    assert.deepEqual([r.repeat_rule, r.repeat_until, r.repeat_day], [null, null, null]);
    const ev = (await service.from('task_events').select('action, changes').eq('task_id', id).order('version')).data;
    assert.equal(ev[0].changes.repeat_rule, 'monthly');
    assert.deepEqual(ev.at(-1).changes, { repeat_rule: ['monthly', null], repeat_until: ['2028-10-31', null] });
    // Tek seferlik görev: tamamlayınca yeni görev açılmaz, yanıt eski biçimde
    const tek = await ac(O, o.id, tumGun(gun()));
    const d = await bitir(O, tek);
    assert.ifError(d.error);
    assert.deepEqual(d.data, { id: tek, version: 2, status: 'updated', task_status: 'done' });
    assert.equal((await gorevler(o.id)).length, 2);
    // Aynı istek kimliği tek kayıt
    const istek = randomUUID();
    const yaz = () => save(O, { request: istek, data: { ...base, ...tumGun(gun(1)), repeat_rule: 'weekly' } });
    const [a, b] = await Promise.all([yaz(), yaz()]);
    assert.equal(a.data.id, b.data.id);
  });

  test('TR-03 tamamlama sıradaki tek görevi açar; yarışta kopya yok', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('tek', { sahip: 'owner', a: 'agent' }, 'all');
    const O = o.u.sahip.client;
    const c = await fx.customerFor(o.id, o.u.a.id);
    const due = new Date(`${gun(2)}T15:00:00+03:00`);
    const id = await ac(O, o.id, {
      title: 'Kira hatırlat', notes: 'Not', due_at: due.toISOString(), remind_at: new Date(due.getTime() - 3_600_000).toISOString(), priority: 'high',
      assigned_to: o.u.a.id, customer_id: c.id, lead_id: c.leadId, repeat_rule: 'weekly', repeat_until: gun(60),
    });
    // Aynı sürümle on eşzamanlı istek: yalnız biri geçer
    const sonuc = await Promise.all(Array.from({ length: 10 }, (_, i) => setStatus(i % 2 ? O : o.u.a.client, id, 1, 'done')));
    assert.equal(sonuc.filter((r) => !r.error).length, 1);
    for (const r of sonuc.filter((x) => x.error)) assert.ok(rejectedWith(r, 'version_conflict'), r.error.message);
    const [n, ...fazla] = await acik(o.id);
    assert.equal(fazla.length, 0, 'tek görev');
    const eski = await row(id);
    assert.equal(eski.repeat_next, n.id);
    assert.equal(yerelGun(n.due_at), gun(9));
    assert.equal(new Date(n.due_at) - new Date(n.remind_at), 3_600_000);
    for (const k of ['title', 'notes', 'all_day', 'priority', 'assigned_to', 'customer_id', 'lead_id', 'created_by', 'repeat_rule', 'repeat_until']) assert.equal(n[k], eski[k], k);
    assert.deepEqual([n.version, n.repeat_next, n.request_id, n.completed_at], [1, null, null, null]);
    assert.deepEqual(sonuc.find((r) => !r.error).data.repeat, { state: 'opened', due_at: sonuc.find((r) => !r.error).data.repeat.due_at, all_day: false });
    assert.ok(rejectedWith(await setStatus(O, id, 1, 'done'), 'version_conflict'), 'eski sürümle ikinci tamamlama');
    assert.equal((await setStatus(O, id, 2, 'done')).data.status, 'unchanged');
    assert.equal((await gorevler(o.id)).length, 2);
    // Geçmişte yalnız yapısal değer
    const ev = (await service.from('task_events').select('action, changes').eq('task_id', n.id)).data;
    assert.equal(ev.length, 1);
    assert.equal(ev[0].changes.repeated, true);
    assert.ok(!JSON.stringify(ev).includes('Kira') && !JSON.stringify(ev).includes('Not'));
  });

  test('TR-04 yeniden açma kopya üretmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('geri', { sahip: 'owner' });
    const O = o.u.sahip.client;
    const id = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'daily' });
    // Tamamla / geri al üç kez: her adımda tek açık görev, toplam kayıt artmaz
    for (let i = 0; i < 3; i++) {
      assert.equal((await bitir(O, id)).data.repeat.state, 'opened');
      assert.deepEqual((await acik(o.id)).map((x) => yerelGun(x.due_at)), [gun(1)]);
      assert.deepEqual((await bitir(O, id, 'open')).data.repeat, { state: 'undone' });
      assert.deepEqual((await acik(o.id)).map((x) => x.id), [id]);
      assert.equal((await gorevler(o.id)).length, 1);
    }
    assert.equal((await row(id)).repeat_rule, 'daily', 'geri alınca tekrar sürer');
    // Sıradaki görev düzenlenmiş: silinmez, tekrar onda kalır; eski görev artık tekrarlanmaz
    await bitir(O, id);
    const [n] = await acik(o.id);
    assert.ifError((await save(O, { id: n.id, version: 1, data: { notes: 'elle yazıldı' } })).error);
    assert.deepEqual((await bitir(O, id, 'open')).data.repeat, { state: 'kept' });
    assert.deepEqual([(await row(id)).repeat_rule, (await row(id)).repeat_next, (await row(n.id)).repeat_rule], [null, null, 'daily']);
    assert.equal((await bitir(O, id)).data.repeat, undefined);
    assert.deepEqual((await acik(o.id)).map((x) => x.id), [n.id]);
    // Sıradaki görev de tamamlanmış: ilk görevi geri açmak zinciri çoğaltmaz
    await bitir(O, n.id);
    const [m] = await acik(o.id);
    await bitir(O, n.id, 'open');
    await bitir(O, n.id);
    assert.equal((await acik(o.id)).length, 1);
    assert.equal(await row(m.id), null, 'geri alınan görev silindi, yenisi açıldı');
    // Yarış: birini geri açarken sıradakini tamamlamak. Hangi sıra olursa olsun aynı günün iki kopyası oluşmaz
    for (let i = 0; i < 6; i++) {
      const p = await fx.makeOrg(`yaris-${i}`, { sahip: 'owner' });
      const P = p.u.sahip.client;
      const ilk = await ac(P, p.id, { ...tumGun(gun()), repeat_rule: 'daily' });
      await bitir(P, ilk);
      const [ikinci] = await acik(p.id);
      const [x, y] = await Promise.all([setStatus(P, ilk, 2, 'open'), setStatus(P, ikinci.id, 1, 'done')]);
      assert.ifError(x.error);
      if (y.error) assert.ok(rejectedWith(y, 'not_found'), y.error.message);
      const kalan = await acik(p.id);
      assert.equal(kalan.filter((k) => k.repeat_rule).length, 1, 'tekrarı tek görev sürdürür');
      assert.equal(new Set(kalan.map((k) => k.due_at)).size, kalan.length, 'aynı günün kopyası yok');
    }
  });

  test('TR-10 yeniden açma: tekrarı sürdüren görev kalmamışsa', async (t) => {
    if (skip) return t.skip(skip);
    const kur = async (ad) => {
      const o = await fx.makeOrg(ad, { sahip: 'owner' });
      const O = o.u.sahip.client;
      const id = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'weekly', repeat_until: gun(60) });
      await bitir(O, id);
      return { o, O, id, n: (await acik(o.id))[0] };
    };
    const tekrarli = async (org) => (await gorevler(org)).filter((x) => x.repeat_rule).map((x) => x.id);

    // Sıradaki iptal edilmiş: tekrar ilk göreve döner, iptal edilen artık tekrarlanmaz
    const a = await kur('iptal');
    await bitir(a.O, a.n.id, 'cancelled');
    assert.deepEqual((await bitir(a.O, a.id, 'open')).data.repeat, { state: 'resumed' });
    const ilk = await row(a.id);
    assert.deepEqual([ilk.repeat_rule, ilk.repeat_until, ilk.repeat_next], ['weekly', gun(60), null]);
    assert.deepEqual(await tekrarli(a.o.id), [a.id]);
    assert.deepEqual((await service.from('task_events').select('changes').eq('task_id', a.n.id).eq('action', 'updated')).data, [{ changes: { repeat_rule: ['weekly', null] } }]);
    assert.equal((await bitir(a.O, a.id)).data.repeat.state, 'opened', 'düzenli iş sürer');
    const [yeni, ...fazla] = await acik(a.o.id);
    assert.deepEqual([yerelGun(yeni.due_at), fazla.length], [gun(7), 0]);
    // İptal edilen görev sonradan geri açılırsa ikinci bir tekrar başlatmaz
    assert.equal((await bitir(a.O, a.n.id, 'open')).data.repeat, undefined);
    assert.equal((await bitir(a.O, a.n.id)).data.repeat, undefined);
    assert.deepEqual((await acik(a.o.id)).map((x) => x.id), [yeni.id]);

    // Sıradaki tamamlanıp sonra iptal edilmiş, ondan sonraki de iptal: tekrar ilk göreve döner, zincirin hiçbir halkası sonradan tekrar taşımaz
    const e = await kur('iptal-zincir');
    await bitir(e.O, e.n.id);
    const [e3] = await acik(e.o.id);
    await bitir(e.O, e.n.id, 'cancelled');
    await bitir(e.O, e3.id, 'cancelled');
    assert.deepEqual((await bitir(e.O, e.id, 'open')).data.repeat, { state: 'resumed' });
    assert.deepEqual(await tekrarli(e.o.id), [e.id]);
    for (const x of [e3.id, e.n.id]) assert.equal((await bitir(e.O, x, 'open')).data.repeat, undefined);
    assert.deepEqual(await tekrarli(e.o.id), [e.id]);

    // İptal edilen sıradaki ÖNCE geri açılmışsa tekrar ondadır
    const b = await kur('iptal-geri');
    await bitir(b.O, b.n.id, 'cancelled');
    await bitir(b.O, b.n.id, 'open');
    assert.deepEqual((await bitir(b.O, b.id, 'open')).data.repeat, { state: 'kept' });
    assert.deepEqual(await tekrarli(b.o.id), [b.n.id]);

    // Sıradakinin tekrarı elle kaldırılmış: "tekrar onunla sürer" denmez
    const c = await kur('tekrarsiz');
    assert.ifError((await save(c.O, { id: c.n.id, version: 1, data: { repeat_rule: null } })).error);
    assert.deepEqual((await bitir(c.O, c.id, 'open')).data.repeat, { state: 'stopped' });
    assert.deepEqual(await tekrarli(c.o.id), []);

    // Sıradaki tamamlanmış; zincirin son görevi açıksa sürer, iptal edilmişse durmuştur
    for (const [ad, son, beklenen] of [['zincir', null, 'kept'], ['zincir-iptal', 'cancelled', 'stopped']]) {
      const d = await kur(ad);
      await bitir(d.O, d.n.id);
      const [m] = await acik(d.o.id);
      if (son) await bitir(d.O, m.id, son);
      assert.deepEqual((await bitir(d.O, d.id, 'open')).data.repeat, { state: beklenen }, ad);
      assert.equal((await row(d.id)).repeat_rule, null);
    }

    // Yarış: ilk görev geri açılırken sıradaki iptal edilir. Tekrarı en çok bir görev taşır
    for (let i = 0; i < 6; i++) {
      const y = await kur(`iptal-yaris-${i}`);
      const [x, z] = await Promise.all([setStatus(y.O, y.id, 2, 'open'), setStatus(y.O, y.n.id, 1, 'cancelled')]);
      assert.ifError(x.error);
      if (z.error) assert.ok(rejectedWith(z, 'not_found'), z.error.message);
      assert.deepEqual(await tekrarli(y.o.id), [y.id]);
    }
  });

  test('TR-05 bitiş ve iptal', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('bitis', { sahip: 'owner' });
    const O = o.u.sahip.client;
    const id = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'daily', repeat_until: gun(1) });
    assert.equal((await bitir(O, id)).data.repeat.state, 'opened', 'bitiş günü dahil');
    const [son] = await acik(o.id);
    assert.deepEqual((await bitir(O, son.id)).data.repeat, { state: 'ended' });
    assert.equal((await acik(o.id)).length, 0);
    const ip = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'daily' });
    assert.equal((await bitir(O, ip, 'cancelled')).data.repeat, undefined);
    assert.equal((await acik(o.id)).length, 0, 'iptal yeni görev açmaz');
    assert.equal((await bitir(O, ip)).data.repeat, undefined, 'iptalden doğrudan tamamlamaya geçiş de açmaz');
    // Çok ileri tarih: yeni görev sınırı aşacaksa tamamlama yine çalışır
    const uzak = await ac(O, o.id, { ...tumGun(gun(5 * 365)), repeat_rule: 'monthly' });
    assert.deepEqual((await bitir(O, uzak)).data.repeat, { state: 'ended' });
  });

  test('TR-06 üyelikten çıkan sorumlu, silinen müşteri, talep, ilan; randevu', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('bag', { sahip: 'owner', a: 'agent', b: 'agent' });
    const O = o.u.sahip.client;
    // Pasif sorumlu: atanmamış açılır; danışman görmez, sahip görür
    const s = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'daily', assigned_to: o.u.a.id });
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', o.id).eq('user_id', o.u.a.id)).error);
    assert.ifError((await bitir(O, s)).error);
    const [n] = await acik(o.id);
    assert.equal(n.assigned_to, null);
    assert.equal(await fx.canRead(O, n.id), true);
    assert.equal(await fx.canRead(o.u.a.client, n.id), false);
    await bitir(O, n.id, 'cancelled');

    // Talep ve ilan silinmiş, randevu: bağ taşınmaz, görev açılır
    const c = await fx.customerFor(o.id, o.u.b.id);
    const tip = (await service.from('property_types').select('id').eq('slug', 'daire').single()).data.id;
    const yer = (await service.from('districts').select('id, city_id').limit(1).single()).data;
    const ilan = await service.from('properties').insert({ organization_id: o.id, title: 'Tekrar deneme satılık daire', listing_type: 'sale', property_type_id: tip, category: 'konut', city_id: yer.city_id, district_id: yer.id, slug: '', reference_no: '', status: 'draft' }).select('id').single();
    assert.ifError(ilan.error);
    const randevu = await service.from('appointments').insert({ organization_id: o.id, customer_id: c.id, scheduled_at: new Date(Date.now() + DAY).toISOString() }).select('id').single();
    assert.ifError(randevu.error);
    const g = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'daily', customer_id: c.id, lead_id: c.leadId, property_id: ilan.data.id, appointment_id: randevu.data.id });
    await bitir(O, g);
    let [k] = await acik(o.id);
    assert.deepEqual([k.customer_id, k.lead_id, k.property_id, k.appointment_id], [c.id, c.leadId, ilan.data.id, null]);
    const simdi = new Date().toISOString();
    assert.ifError((await service.from('properties').update({ deleted_at: simdi }).eq('id', ilan.data.id)).error);
    assert.ifError((await service.from('leads').update({ deleted_at: simdi }).eq('id', c.leadId)).error);
    assert.equal((await bitir(O, k.id)).data.repeat.state, 'opened');
    [k] = await acik(o.id);
    assert.deepEqual([k.customer_id, k.lead_id, k.property_id], [c.id, null, null]);

    // Müşteri silinince açık görev iptal olur; tekrar durur, geri açılamaz
    assert.ifError((await service.from('customers').update({ deleted_at: simdi }).eq('id', c.id)).error);
    assert.equal((await row(k.id)).status, 'cancelled');
    assert.ok(rejectedWith(await bitir(O, k.id, 'open'), 'invalid_task'));
    assert.equal((await acik(o.id)).length, 0);

    // Yarış: müşteri silinirken görev tamamlanırsa silinmiş müşteriye bağlı açık görev kalmaz, kilitlenme olmaz
    for (let i = 0; i < 8; i++) {
      const m = await fx.customerFor(o.id);
      const y = await ac(O, o.id, { ...tumGun(gun()), repeat_rule: 'daily', customer_id: m.id });
      const [sil, tamam] = await Promise.all([service.from('customers').update({ deleted_at: new Date().toISOString() }).eq('id', m.id), setStatus(O, y, 1, 'done')]);
      assert.ifError(sil.error);
      if (tamam.error) assert.ok(rejectedWith(tamam, 'version_conflict'), tamam.error.message);
      assert.equal((await acik(o.id)).length, 0, `deneme ${i}`);
    }
  });

  test('TR-07 kısıtlı abonelik, süresi biten paket ve "yalnız site ve ilan" kipi', async (t) => {
    if (skip) return t.skip(skip);
    const k = await fx.makeOrg('kisitli', { sahip: 'owner' });
    const K = k.u.sahip.client;
    const kg = await ac(K, k.id, { ...tumGun(gun()), repeat_rule: 'daily' });
    assert.ifError((await service.from('subscriptions').update({ renewal_at: new Date(Date.now() - 12 * DAY).toISOString() }).eq('organization_id', k.id)).error);
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      const r = await bitir(K, kg);
      assert.ifError(r.error, 'tamamlama açık');
      assert.deepEqual(r.data.repeat, { state: 'restricted' });
      assert.equal((await gorevler(k.id)).length, 1);
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
    // Abonelik yenilenince görev yeniden açılıp tamamlanırsa tekrar kaldığı yerden sürer
    assert.ifError((await bitir(K, kg, 'open')).error);
    assert.equal((await bitir(K, kg)).data.repeat.state, 'opened');

    const e = await fx.makeOrg('biten', { sahip: 'owner' });
    const eg = await ac(e.u.sahip.client, e.id, { ...tumGun(gun()), repeat_rule: 'daily' });
    assert.ifError((await service.from('subscriptions').update({ status: 'expired' }).eq('organization_id', e.id)).error);
    assert.deepEqual((await bitir(e.u.sahip.client, eg)).data.repeat, { state: 'restricted' });

    const so = await fx.makeOrg('kipli', { sahip: 'owner' }, 'own', 'kurumsal');
    const sg = await ac(so.u.sahip.client, so.id, { ...tumGun(gun()), repeat_rule: 'daily' });
    assert.ifError((await service.from('org_feature_grants').insert({ organization_id: so.id, feature_key: 'org.site_only', enabled: true, reason: 'tr-deneme' })).error);
    const kipte = await bitir(so.u.sahip.client, sg);
    assert.ok(rejectedWith(kipte, 'site_only_mode'), JSON.stringify(kipte));
    assert.ok((await save(so.u.sahip.client, { data: { organization_id: so.id, title: 'x', ...tumGun(gun()), repeat_rule: 'daily' } })).error);
    assert.equal((await gorevler(so.id)).length, 1, 'kipte görev açılmaz');
  });

  test('TR-08 ofis ayrımı, rol ve doğrudan yazım', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('izin', { sahip: 'owner', a: 'agent', b: 'agent', izleyici: 'viewer' }, 'own');
    const x = await fx.makeOrg('komsu', { sahip: 'owner' });
    const id = await ac(o.u.a.client, o.id, { ...tumGun(gun()), repeat_rule: 'daily' });
    for (const [ad, kim] of [['başka ofis', x.u.sahip], ['ilgisiz danışman', o.u.b], ['izleyici', o.u.izleyici]]) {
      assert.ok(rejectedWith(await setStatus(kim.client, id, 1, 'done'), 'not_found'), ad);
      assert.ok(rejectedWith(await save(kim.client, { id, version: 1, data: { repeat_rule: 'weekly' } }), 'not_found'), ad);
    }
    assert.equal((await gorevler(o.id)).length, 1);
    assert.equal((await gorevler(x.id)).length, 0);
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    for (const [ad, client] of [['ziyaretçi', anon], ['sahip', o.u.sahip.client]]) {
      assert.ok((await client.rpc('_crm_task_repeat', { p_task: { id, organization_id: o.id } })).error, `${ad}: açma fonksiyonu kapalı`);
      assert.ok((await client.rpc('crm_task_next_due', { p_due: new Date().toISOString(), p_all_day: true, p_rule: 'daily', p_day: null, p_now: new Date().toISOString() })).error, `${ad}: hesap fonksiyonu kapalı`);
      assert.ok((await client.from('tasks').update({ repeat_rule: 'weekly' }).eq('id', id)).error, `${ad}: doğrudan yazım kapalı`);
    }
    assert.equal((await bitir(o.u.a.client, id)).data.repeat.state, 'opened');
    const [n] = await acik(o.id);
    assert.deepEqual([n.assigned_to, n.created_by], [o.u.a.id, o.u.a.id]);
    assert.equal(await fx.canRead(o.u.b.client, n.id), false);
    assert.equal(await fx.canRead(x.u.sahip.client, n.id), false);
  });

  test('TR-09 bildirimler', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('bildirim', { sahip: 'owner', a: 'agent' });
    const A = o.u.a.client;
    // Saatli görev dün; sıradaki bugün ya da yarın. Tüm gün kullanılır ki sonuç saate bağlı olmasın: dün → bugün
    const id = await ac(o.u.sahip.client, o.id, { ...tumGun(gun(-1)), remind_at: `${gun(-1)}T00:00:00+03:00`, assigned_to: o.u.a.id, repeat_rule: 'daily' });
    assert.ifError((await bitir(o.u.sahip.client, id)).error);
    const [n] = await acik(o.id);
    assert.equal(yerelGun(n.due_at), gun());
    assert.ifError((await A.rpc('crm_sync_my_notifications')).error);
    const oku = async () => (await A.from('notifications').select('kind').eq('entity_id', n.id)).data.map((x) => x.kind).sort();
    assert.deepEqual(await oku(), ['task_assigned', 'task_due', 'task_reminder']);
    assert.ifError((await bitir(o.u.sahip.client, id, 'open')).error);
    assert.deepEqual(await oku(), [], 'geri alınan görevin bildirimi kalmaz');
  });
});
