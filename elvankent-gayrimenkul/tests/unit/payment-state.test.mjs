/**
 * P6-1 · Ödeme olayı durum makinesi (src/modules/billing/state.ts; saf). Veritabanı karşılığı
 * platform_apply_payment_event() aynı tabloya göre tests/security/payment-provider.test.mjs (PP-04) ile sınanır.
 *
 *   PS-01  tüm olay × durum tablosu (5 olay × 5 durum, ayrıca abonelik yok)
 *   PS-02  sırasız olay: eski başarısızlık past_due yapmaz; eski iptal uygulanmaz; eski başarı yeni gecikmeyi silmez;
 *          yeni iptal bildirimi eski başarıyla silinmez
 *   PS-03  geçersiz girdi: gelecekteki olay zamanı, başarılı ödemede eksik / 400 günden ileri dönem sonu
 *   PS-04  her olay türü ele alınır (veritabanı türüyle birebir)
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transition, validatePaymentEvent, InvalidPaymentEvent } from '@/modules/billing/state';
import { PAYMENT_EVENT_KINDS } from '@/modules/billing/provider/types';

const NOW = new Date('2027-03-01T12:00:00Z');
const d = (days) => new Date(NOW.getTime() + days * 86_400_000);
const sub = (status, extra = {}) => ({ status, renewalAt: d(10), cancelledAt: null, lastSucceededAt: d(-20), lastFailedAt: null, ...extra });
const ev = (kind, extra = {}) => ({ kind, occurredAt: d(-1), periodEnd: kind === 'payment_succeeded' ? d(40) : null, ...extra });
const STATUSES = ['trialing', 'active', 'past_due', 'cancelled', 'expired'];

describe('PS-01 olay × durum tablosu', () => {
  // [olay, durum] → [sonuç, yeni durum | null]
  const table = {
    payment_succeeded: { trialing: ['applied', 'active'], active: ['applied', 'active'], past_due: ['applied', 'active'], cancelled: ['inactive_subscription', null], expired: ['inactive_subscription', null] },
    payment_failed: { trialing: ['recorded', null], active: ['past_due', 'past_due'], past_due: ['recorded', null], cancelled: ['recorded', null], expired: ['recorded', null] },
    payment_pending: Object.fromEntries(STATUSES.map((s) => [s, ['recorded', null]])),
    refund: Object.fromEntries(STATUSES.map((s) => [s, ['recorded', null]])),
    subscription_cancelled: { trialing: ['cancel_scheduled', 'trialing'], active: ['cancel_scheduled', 'active'], past_due: ['cancel_scheduled', 'past_due'], cancelled: ['inactive_subscription', null], expired: ['inactive_subscription', null] },
  };
  for (const kind of PAYMENT_EVENT_KINDS) {
    for (const status of STATUSES) {
      test(`${kind} × ${status}`, () => {
        const t = transition(sub(status), ev(kind), NOW);
        const [result, next] = table[kind][status];
        assert.equal(t.result, result);
        assert.equal(t.next?.status ?? null, next);
      });
    }
    test(`${kind} × abonelik yok → no_subscription`, () => {
      assert.deepEqual(transition(null, ev(kind), NOW), { result: 'no_subscription', next: null });
    });
  }
  test('başarı: renewal_at = dönem sonu; dönem sonu ileri değilse uzatma yok; geçmiş dönem sonu uzatmaz', () => {
    assert.equal(transition(sub('active'), ev('payment_succeeded'), NOW).next.renewalAt.getTime(), d(40).getTime());
    assert.equal(transition(sub('active', { renewalAt: d(50) }), ev('payment_succeeded'), NOW).result, 'no_extension');
    assert.equal(transition(sub('active', { renewalAt: d(40) }), ev('payment_succeeded'), NOW).result, 'no_extension');
    assert.equal(transition(sub('active', { renewalAt: d(-30) }), ev('payment_succeeded', { periodEnd: d(-1) }), NOW).result, 'no_extension');
    assert.equal(transition(sub('active', { renewalAt: null }), ev('payment_succeeded'), NOW).result, 'applied');
  });
  test('başarısızlık: süresiz aktif (renewal_at yok, ör. Elvankent) gecikmeye düşmez', () => {
    assert.deepEqual(transition(sub('active', { renewalAt: null }), ev('payment_failed'), NOW), { result: 'recorded', next: null });
  });
  test('iptal: durum değişmez, renewal_at korunur, cancelled_at = olay zamanı (dönem sonunda iptal)', () => {
    const t = transition(sub('active'), ev('subscription_cancelled', { occurredAt: d(-2) }), NOW);
    assert.deepEqual(t.next, { status: 'active', renewalAt: d(10), cancelledAt: d(-2) });
    // Daha önce daha erken bir iptal varsa yeniden yazılmaz
    assert.equal(transition(sub('active', { cancelledAt: d(-5) }), ev('subscription_cancelled', { occurredAt: d(-2) }), NOW).result, 'recorded');
    // Daha geç kaydedilmiş iptal, daha erken olayla öne çekilir
    assert.equal(transition(sub('active', { cancelledAt: d(-1) }), ev('subscription_cancelled', { occurredAt: d(-3) }), NOW).next.cancelledAt.getTime(), d(-3).getTime());
  });
  test('iade ve bekleyen ödeme hiçbir alanı değiştirmez', () => {
    for (const kind of ['refund', 'payment_pending']) assert.equal(transition(sub('active'), ev(kind, { periodEnd: d(90) }), NOW).next, null);
  });
});

describe('PS-02 sırasız olay', () => {
  test('son başarılı ödemeden ESKİ başarısızlık → stale (past_due YAPMAZ); eşit zaman da eski sayılır', () => {
    const s = sub('active', { lastSucceededAt: d(-3) });
    assert.deepEqual(transition(s, ev('payment_failed', { occurredAt: d(-4) }), NOW), { result: 'stale', next: null });
    assert.deepEqual(transition(s, ev('payment_failed', { occurredAt: d(-3) }), NOW), { result: 'stale', next: null });
    assert.equal(transition(s, ev('payment_failed', { occurredAt: d(-2) }), NOW).result, 'past_due');
  });
  test('ilk ödeme öncesi başarısızlık (önceki başarı yok) uygulanır', () => {
    assert.equal(transition(sub('active', { lastSucceededAt: null }), ev('payment_failed'), NOW).result, 'past_due');
  });
  test('son başarıdan eski iptal bildirimi → stale', () => {
    assert.equal(transition(sub('active', { lastSucceededAt: d(-3) }), ev('subscription_cancelled', { occurredAt: d(-4) }), NOW).result, 'stale');
  });
  test('geç gelen eski başarı: daha yeni başarısızlık varsa past_due sürer, dönem yine uzar', () => {
    const t = transition(sub('past_due', { lastFailedAt: d(-2) }), ev('payment_succeeded', { occurredAt: d(-5) }), NOW);
    assert.equal(t.result, 'applied');
    assert.deepEqual([t.next.status, t.next.renewalAt.getTime()], ['past_due', d(40).getTime()]);
    const newer = transition(sub('past_due', { lastFailedAt: d(-6) }), ev('payment_succeeded', { occurredAt: d(-5) }), NOW);
    assert.equal(newer.next.status, 'active');
  });
  test('geç gelen eski başarı daha yeni iptal bildirimini silmez; yeni başarı iptali kaldırır', () => {
    assert.equal(transition(sub('active', { cancelledAt: d(-2) }), ev('payment_succeeded', { occurredAt: d(-5) }), NOW).next.cancelledAt.getTime(), d(-2).getTime());
    assert.equal(transition(sub('active', { cancelledAt: d(-6) }), ev('payment_succeeded', { occurredAt: d(-5) }), NOW).next.cancelledAt, null);
  });
});

describe('PS-03 geçersiz girdi', () => {
  test('olay zamanı yok / geçersiz / 10 dakikadan fazla gelecekte', () => {
    for (const occurredAt of [null, new Date('x'), new Date(NOW.getTime() + 11 * 60_000)]) {
      assert.throws(() => transition(sub('active'), ev('payment_pending', { occurredAt }), NOW), (e) => e instanceof InvalidPaymentEvent && e.code === 'invalid_occurred_at');
    }
    assert.doesNotThrow(() => validatePaymentEvent(ev('payment_pending', { occurredAt: new Date(NOW.getTime() + 5 * 60_000) }), NOW));
  });
  test('başarılı ödemede dönem sonu zorunlu ve en çok 400 gün ileride', () => {
    for (const periodEnd of [null, d(401)]) {
      assert.throws(() => transition(sub('active'), ev('payment_succeeded', { periodEnd }), NOW), (e) => e.code === 'invalid_period_end');
    }
    assert.equal(transition(sub('active'), ev('payment_succeeded', { periodEnd: d(399) }), NOW).result, 'applied');
  });
});

describe('PS-04 olay türleri veritabanıyla aynı', () => {
  test('payment_event_kind türü = PAYMENT_EVENT_KINDS', () => {
    const sql = readFileSync(new URL('../../supabase/pending/20270531000001_payment_provider.sql', import.meta.url), 'utf8');
    const m = sql.match(/create type public\.payment_event_kind as enum \(([^)]*)\)/);
    assert.deepEqual(m[1].split(',').map((s) => s.trim().replace(/'/g, '')), [...PAYMENT_EVENT_KINDS]);
  });
});
