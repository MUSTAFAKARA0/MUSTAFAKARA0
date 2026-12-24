/**
 * BN-xx · Kayıtlı bildirim ayarı değiştirilebilir ve işlem kaydına yalnız değişen alanın adı yazılır
 * (supabase/pending/20270616000002_notification_audit_fix.sql). Panelin kullandığı yol: oturum açmış kullanıcı + upsert.
 *   BN-01  ilk kayıt; sonra adres, kapatma, açma ve ikisi birlikte değişir
 *   BN-02  aynı değerle kaydetmek kayıt üretmez
 *   BN-03  işlem kaydında e-posta adresi yok; kaydı yapan ve hedef doğru
 *   BN-04  başka ofisin üyesi, yetkisiz rol ve ziyaretçi değiştiremez; ayar ve kayıt aynı kalır
 *   BN-05  fonksiyonun kipi, arama yolu ve tetikleyicisi temel şemadaki gibi
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { anon, denied, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const TABLO = 'organization_notification_settings';
const skip = missing ? 'Yerel Supabase ve DB_URL tanımlı değil' : false;

describe('BN bildirim ayarı ve işlem kaydı', { skip }, () => {
  const w = makeWorld('bn');
  let A;
  let B;
  const kaydet = (kisi, ofis, emails, acik) =>
    kisi.client.from(TABLO).upsert({ organization_id: ofis.id, notify_new_lead: acik, emails, updated_by: kisi.id, updated_at: new Date().toISOString() }, { onConflict: 'organization_id' }).select('notify_new_lead, emails');
  const ayar = async (ofis) => ok(await service.from(TABLO).select('notify_new_lead, emails').eq('organization_id', ofis.id).maybeSingle());
  const kayitlar = async (ofis) => ok(await service.from('audit_logs').select('id, actor_id, target_type, target_id, target_label, metadata').eq('organization_id', ofis.id).eq('action', 'settings.updated').eq('target_type', 'settings').order('id'));
  const e = (ad) => `${ad}-${w.run}@example.test`;

  before(async () => {
    await w.start();
    A = await w.org('a', { sahip: 'owner', danisman: 'agent' });
    B = await w.org('b', { sahip: 'owner' });
  });
  after(() => w.stop());

  test('BN-01 adres, kapatma, açma ve ikisi birlikte kaydedilir; kayda yalnız değişen alan yazılır', async () => {
    const adimlar = [
      ['ilk kayıt', [e('bir')], true, ['notify_new_lead', 'notify_emails']],
      ['adres', [e('iki')], true, ['notify_emails']],
      ['kapatma', [e('iki')], false, ['notify_new_lead']],
      ['açma', [e('iki')], true, ['notify_new_lead']],
      ['ikisi birlikte', [e('uc'), e('dort')], false, ['notify_new_lead', 'notify_emails']],
      ['adresleri boşaltma', [], false, ['notify_emails']],
    ];
    let onceki = (await kayitlar(A)).length;
    for (const [ad, emails, acik, alanlar] of adimlar) {
      const r = await kaydet(A.u.sahip, A, emails, acik);
      assert.ifError(r.error);
      assert.deepEqual(await ayar(A), { notify_new_lead: acik, emails }, ad);
      const k = await kayitlar(A);
      assert.equal(k.length, onceki + 1, `${ad}: tek işlem kaydı`);
      assert.deepEqual(k.at(-1).metadata, { fields: alanlar }, ad);
      onceki = k.length;
    }
  });

  test('BN-02 aynı değerle kaydetmek işlem kaydı üretmez', async () => {
    const once = await kayitlar(A);
    const simdi = await ayar(A);
    assert.ifError((await kaydet(A.u.sahip, A, simdi.emails, simdi.notify_new_lead)).error);
    assert.deepEqual(await ayar(A), simdi);
    assert.deepEqual(await kayitlar(A), once);
  });

  test('BN-03 işlem kaydında e-posta adresi yok; kaydı yapan ve hedef doğru', async () => {
    const k = await kayitlar(A);
    assert.equal(k.length, 6);
    for (const x of k) {
      assert.equal(x.actor_id, A.u.sahip.id);
      assert.deepEqual([x.target_type, x.target_id, x.target_label], ['settings', A.id, null]);
    }
    assert.doesNotMatch(JSON.stringify(k), /@|example\.test/);
  });

  test('BN-04 başka ofisin üyesi, yetkisiz rol ve ziyaretçi değiştiremez', async () => {
    assert.ifError((await kaydet(B.u.sahip, B, [e('b')], true)).error);
    const once = [await ayar(A), await ayar(B), await kayitlar(A), await kayitlar(B)];
    for (const [ad, istemci, ofis] of [['B sahibi → A', B.u.sahip.client, A], ['A sahibi → B', A.u.sahip.client, B], ['A danışmanı → A', A.u.danisman.client, A], ['ziyaretçi → A', anon, A]]) {
      const degisiklik = { notify_new_lead: true, emails: [e('saldirgan')] };
      assert.ok(denied(await istemci.from(TABLO).update(degisiklik).eq('organization_id', ofis.id).select('organization_id')), `${ad}: güncelleme`);
      assert.ok((await istemci.from(TABLO).upsert({ organization_id: ofis.id, ...degisiklik }, { onConflict: 'organization_id' })).error, `${ad}: upsert`);
    }
    assert.deepEqual([await ayar(A), await ayar(B), await kayitlar(A), await kayitlar(B)], once);
  });

  test('BN-05 fonksiyonun kipi, arama yolu ve tetikleyicisi temel şemadaki gibi', () => {
    assert.equal(psql("select p.prosecdef, p.proconfig, (select count(*) from pg_trigger t where t.tgfoid = p.oid and t.tgenabled = 'O' and t.tgtype = 21) from pg_proc p where p.oid = 'public.audit_notification_settings()'::regprocedure"), 't|{"search_path=\\"\\""}|1');
  });
});
