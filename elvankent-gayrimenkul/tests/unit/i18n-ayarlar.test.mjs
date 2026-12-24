/**
 * Dil paketi B3: ayarlar, hesabım, kullanıcılar, abonelik ve alan adı. Kural, sıra ve ton dile göre değişmez; yalnız metin değişir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { trCevirici } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
import { ALAN_ADI } from '@/i18n/tr/panel/alan-adi';
import { ALAN_ADI_ISLEM } from '@/i18n/tr/panel/alan-adi-islem';
import { EKIP_ISLEM } from '@/i18n/tr/panel/ekip-islem';
import { FATURA_BILGISI } from '@/i18n/tr/panel/fatura-bilgisi';
import { GIRIS } from '@/i18n/tr/panel/giris';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { UYE_FORMU } from '@/i18n/tr/panel/uye-formu';
import { memberDialogTitle } from '@/components/admin/users/member-dialog-title';
import { billingProfileSchema, faturaSemasi } from '@/modules/billing/billing-profile';
import { ENTITLEMENT_PHASE_LABELS, entitlementPhaseLabels, eventLabel } from '@/modules/billing/payment-admin';
import { comparePlans } from '@/modules/billing/plan-compare';
import { performMemberReset, RESET_DENIAL_MESSAGE } from '@/modules/platform/member-reset';
import { PLAN_PRECHECK_MESSAGE } from '@/modules/platform/plan-precheck';
import { ActionError, runAction, toActionFailure } from '@/platform/actions';

const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;
const diller = [['tr', trCevirici], ['en', en]];

describe('I18N-B3 fatura ve abonelik', () => {
  test('fatura şeması: iki dilde aynı kural ve aynı alanlar', () => {
    const veriler = [
      {},
      { legal_name: 'x', tax_kind: 'vkn', tax_number: '1', tax_office: 'x', city: 'x', district: 'x', address_line: 'x', billing_email: 'x' },
      { legal_name: 'a\u202Eb'.repeat(80), tax_kind: 'tckn', tax_number: '123', address_line: 'y'.repeat(301), billing_email: `${'a'.repeat(260)}@example.test` },
    ];
    for (const v of veriler) {
      const [a, b] = [billingProfileSchema, faturaSemasi(en(FATURA_BILGISI))].map((s) => s.safeParse(v).error.issues);
      assert.deepEqual(b.map((i) => i.path), a.map((i) => i.path));
      for (const i of b) if (!a.some((x) => x.message === i.message)) assert.doesNotMatch(i.message, TURKCE);
    }
    assert.equal(faturaSemasi(en(FATURA_BILGISI)).safeParse(veriler[1]).error.issues.find((i) => i.path[0] === 'tax_office').message, 'Tax office must be at least 2 characters.');
  });
  test('paket karşılaştırma: sayı ve fiyat aynı, biçim ve etiket dile göre', () => {
    const plan = { id: 'p', name: 'P', currency: 'TRY', sort_order: 1, max_users: 1500, max_properties: null, max_storage_mb: 2560, price_monthly: 1234.5 };
    const [x] = comparePlans([plan], [{ plan_id: 'p', feature_key: 'domain.custom' }], 'p', { t: en(ABONELIK_SAYFASI), ozellik: en(OZELLIKLER) });
    assert.match(x.price, /1,234\.50 \/ month$/);
    assert.deepEqual([x.quotas, x.features, x.current], [{ users: '1,500', properties: 'No limit', storage: '2.5 GB' }, ['Custom domain'], true]);
    assert.equal(comparePlans([{ ...plan, price_monthly: null }], [], null, { t: en(ABONELIK_SAYFASI), ozellik: en(OZELLIKLER) })[0].price, 'Ask for a quote');
  });
  test('ödeme olayı ve abonelik aşaması: ton aynı, ad çevrilir; "ödeme alındı" yalnız gerçek ödemeye denir', () => {
    const uzatma = { kind: 'payment_succeeded', status: 'succeeded', provider: 'manual', provider_event_id: 'manual-ext-1' };
    for (const r of [uzatma, { ...uzatma, provider_event_id: 'x' }, { ...uzatma, kind: 'refund', provider_event_id: 'x' }, { ...uzatma, kind: null, status: 'cancelled', provider_event_id: 'x' }]) assert.equal(eventLabel(r, en(ABONELIK_SAYFASI)).tone, eventLabel(r).tone);
    assert.deepEqual([eventLabel(uzatma, en(ABONELIK_SAYFASI)).label, eventLabel({ ...uzatma, provider_event_id: 'x' }, en(ABONELIK_SAYFASI)).label], ['Period extended', 'Payment received']);
    const ing = entitlementPhaseLabels(en(ABONELIK_SAYFASI));
    assert.deepEqual(Object.keys(ing), Object.keys(ENTITLEMENT_PHASE_LABELS));
    for (const [k, v] of Object.entries(ing)) {
      assert.equal(v.tone, ENTITLEMENT_PHASE_LABELS[k].tone);
      assert.doesNotMatch(v.label + v.hint, TURKCE);
    }
    for (const k of ['restricted', 'suspended']) assert.match(ing[k].hint, /your data is not deleted/);
  });
});

describe('I18N-B3 ekip', () => {
  test('davet hatası arama sırası: özel kod genel "forbidden"dan önce', () => {
    const sira = Object.keys(EKIP_ISLEM.tr).filter((k) => k.startsWith('davet.'));
    assert.ok(sira.indexOf('davet.admin_peer_forbidden') < sira.indexOf('davet.forbidden'));
    assert.equal(sira[0], 'davet.owner_required');
  });
  test('kod → ileti haritası: Türkçe message, kullanıcının dilinde sonuç', () => {
    const e = new ActionError(PLAN_PRECHECK_MESSAGE.plan_limit_users, 'plan_limit_users');
    assert.match(e.message, /^Planınızın kullanıcı limitine ulaşıldı\./);
    assert.match(toActionFailure(e, en).error, /^You have reached your plan’s user limit\./);
    assert.match(toActionFailure(new ActionError(RESET_DENIAL_MESSAGE.owner_required), en).error, /^Only the office owner/);
  });
  test('başarı iletisi hazır metin ya da ileti işlevi olabilir', async () => {
    const is = async () => null;
    assert.equal((await runAction(is, 'Hazır')).message, 'Hazır');
    assert.equal((await runAction(is)).message, undefined);
    assert.equal((await runAction(is, (_, cevir) => cevir(EKIP_ISLEM)('rolGuncellendi'))).message, 'Rol güncellendi.');
  });
  test('yarım kalan sıfırlama: açık oturum uyarısı iki dilde de söylenir ve anılan düğme ekrandakiyle aynıdır', async () => {
    const deps = { listFactorIds: async () => ({ ids: ['f'] }), deleteFactor: async () => ({ ok: true }), requirePasswordChange: async () => ({ ok: true }), setPassword: async () => ({ ok: false }), generatePassword: () => 'x', sendRecoveryLink: async () => ({ ok: true }) };
    const [a, b] = await Promise.all(diller.map(([, c]) => performMemberReset(deps, { kind: 'mfa', userId: 'u' }, c(EKIP_ISLEM))));
    assert.match(a.error, /KAPATILAMADI/);
    assert.match(b.error, /NOT closed/);
    assert.deepEqual([b.ok, b.mfa, b.password, b.sessions], [a.ok, a.mfa, a.password, a.sessions]);
    for (const [i, [, c]] of diller.entries()) assert.ok([a, b][i].recovery.includes(`"${c(UYE_FORMU)('sifreBaglantisi')}"`));
  });
  test('iletide anılan düğme ve bölüm adları iki dilde de ekrandakiyle aynı', () => {
    for (const [, c] of diller) {
      const [u, e, g] = [c(UYE_FORMU), c(EKIP_ISLEM), c(GIRIS)];
      assert.ok(u('davetGitmedi').includes(`"${u('yenidenGonder')}"`));
      assert.ok(u('etkinlestirmeGitmedi').includes(`"${u('davetiTekrarGonder')}"`));
      for (const k of ['baskaOfisSifre', 'beklemiyor', 'sifirlama.postaSonra', 'uyeDavet.account_active']) assert.ok(e(k).includes(`"${g('sifremiUnuttum')}"`), k);
    }
    assert.equal(memberDialogTitle({ invited: true, invitationSent: false, awaiting: true }, en(UYE_FORMU)), 'Invitation created, email not sent');
  });
});

describe('I18N-B3 alan adı', () => {
  test('cümle içindeki düğme adı ilk geçtiği yerde vurgulanır; adımlar ekrandaki adları anar', () => {
    for (const [, c] of diller) {
      const [a, s] = [c(ALAN_ADI), c(ALAN_ADI_ISLEM)];
      for (const [k, d] of [['dogrulaAciklama', 'dogrula'], ['sahiplik', 'kontrolEt'], ['sahiplikTarihli', 'kontrolEt']]) {
        const dugme = a(d);
        assert.equal(a(k, { dugme: '§', tarih: 'T' }).indexOf('§'), a(k, { dugme, tarih: 'T' }).indexOf(dugme), k);
      }
      assert.ok(s('adim2').includes(`"${a('dogrula')}"`) && s('adim3').includes(`"${a('kontrolEt')}"`) && s('adim4').includes(`"${a('durum.active')}"`));
    }
  });
});
