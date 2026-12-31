// Konsol › KARAYS talepleri: silme yalnız süper yöneticiye açıktır, önce işlem kaydı yazılır, kayıtta kişisel veri yoktur.
// Bildirim e-postasında kişinin adı, iletişim bilgisi ve mesajı bulunmaz. Gerçek eylem ve gerçek bildirim çalışır; yalnız ağ sahtedir.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { deger, eylemOrtami, gunluk, hata, uuid } from '../support/eylem-ortami.mjs';

process.env.EMAIL_PROVIDER = 'resend';
process.env.RESEND_API_KEY = 'birim-testi';
process.env.EMAIL_FROM = 'KARAYS <deneme@example.test>';
const ortam = await eylemOrtami();
const { deleteKarayLead } = await import('@/app/actions/karay-admin');
const { notifyPlatformLead } = await import('@/modules/karay/notify');
const TALEP = uuid(77);
const KISISEL = { full_name: 'Deneme Kişi', email: 'kisi@example.test', phone: '0555 000 00 00', company: 'Deneme Emlak', city: 'Ankara', message: 'Gizli mesaj' };

beforeEach(() => {
  ortam.sifirla({ superAdmin: true });
  ortam.cevap['GET platform_leads'] = deger({ id: TALEP });
  ortam.cevap['DELETE platform_leads'] = deger([]);
});

test('süper yönetici siler: tek talep silinir, kayıt önce yazılır ve yalnız talebin kimliğini taşır', async () => {
  const sonuc = await deleteKarayLead(TALEP);
  assert.equal(sonuc.ok, true, JSON.stringify(sonuc));
  const cagri = ortam.ag.calls;
  const kayit = cagri.findIndex((c) => c.table === 'rpc/log_security_event');
  const silme = cagri.findIndex((c) => c.method === 'DELETE');
  assert.ok(kayit >= 0 && kayit < silme, 'kayıt silmeden önce');
  assert.equal(cagri[silme].params.get('id'), `eq.${TALEP}`);
  const govde = JSON.parse(cagri[kayit].body);
  assert.deepEqual([govde.p_action, govde.p_target_id, govde.p_target_label], ['platform.lead_deleted', TALEP, null]);
});

test('işlem kaydı yazılamazsa talep silinmez', async (t) => {
  gunluk(t);
  ortam.cevap['rpc/log_security_event'] = hata('XX000', 'kayıt yok', 500);
  const sonuc = await deleteKarayLead(TALEP);
  assert.deepEqual([sonuc.ok, sonuc.code], [false, 'audit_unavailable']);
  assert.ok(!ortam.istekler().some((i) => i.startsWith('DELETE')));
});

test('ofis yöneticisi, oturumsuz istek, bozuk ya da olmayan kimlik silme yapamaz', async (t) => {
  gunluk(t);
  for (const secenek of [{ superAdmin: false }, { oturum: false }, { superAdmin: true, aal: 'aal1', mfa: true }]) {
    ortam.sifirla(secenek);
    ortam.cevap['GET platform_leads'] = deger({ id: TALEP });
    ortam.cevap['DELETE platform_leads'] = deger([]);
    if (secenek.mfa) ortam.cevap['rpc/platform_admin_mfa_required'] = deger(true);
    assert.equal((await deleteKarayLead(TALEP)).ok, false, JSON.stringify(secenek));
    assert.ok(!ortam.istekler().some((i) => i.startsWith('DELETE')), JSON.stringify(secenek));
  }
  ortam.sifirla({ superAdmin: true });
  ortam.cevap['GET platform_leads'] = deger([]);
  assert.equal((await deleteKarayLead('1 or 1=1')).ok, false);
  assert.equal((await deleteKarayLead(TALEP)).code, 'not_found');
  assert.ok(!ortam.istekler().some((i) => i.startsWith('DELETE')));
});

test('bildirim e-postası: konu ve gövdede kişisel veri yok', async (t) => {
  ortam.cevap['GET platform_settings'] = deger({ lead_notify_emails: ['yonetici@example.test'] });
  ortam.cevap['GET platform_leads'] = deger({ kind: 'demo', ...KISISEL });
  const giden = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    giden.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: 'x' }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  await notifyPlatformLead(TALEP);
  assert.equal(giden.length, 1);
  assert.equal(giden[0].subject, 'KARAYS · yeni demo talebi');
  const metin = JSON.stringify(giden[0]);
  for (const v of Object.values(KISISEL)) assert.ok(!metin.includes(v), v);
});
