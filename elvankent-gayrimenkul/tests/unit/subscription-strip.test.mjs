/**
 * KI-21 · abonelik durum şeridi modeli (src/modules/billing/subscription-strip.ts).
 * Geçerli karar 06.12.2026: süreler ayardan okunur, kısıtlama yalnız enforce_subscription_policy açıkken uygulanır. Kapalıyken ya da
 * ayar okunamadığında hiçbir metin kısıtlama söylemez. Gün sınırları veritabanındaki org_entitlement_core ile aynıdır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EXPORT_HREF,
  calendarDay,
  cancellationText,
  subscriptionStrip,
  trialDaysLeft,
  trialEnded,
} from '../../src/modules/billing/subscription-strip.ts';

// 31.10.2026 15:00 İstanbul
const now = new Date('2026-10-31T12:00:00Z');
const row = (fields) => ({ trial_ends_at: null, renewal_at: null, cancelled_at: null, started_at: null, updated_at: null, ...fields });
const OFF = { enforced: false, paid_grace_days: 7, site_suspend_after_days: 30 };
const ON = { ...OFF, enforced: true };
const strip = (fields, canExport = true, at = now, policy = OFF) => subscriptionStrip(row(fields), { canExport, policy, now: at });
const say = (fields, policy, at = now) => strip(fields, true, at, policy);
/** Politika kapalıyken söylenmeyecek sözler */
const RESTRICTION = /kısıt|askı|salt okunur|kapan|kesinti|o güne kadar|o zamana kadar/i;

// Hiçbir metin açık alt kararları vaat etmemeli (saat, kanal, kısıt türü, saklama süresi, silme tarihi)
const FORBIDDEN = [/saat\s*\d/i, /e-posta|sms|telefon/i, /bakım modu/i, /yeni kayıt/i, /\bsilinecek\b/i, /saklan(ır|acak)/i, /404/];
function assertNoPromises(s) {
  for (const re of FORBIDDEN) assert.doesNotMatch(s.message, re, `${s.state}: ${s.message}`);
}

describe('KI-21 subscriptionStrip', () => {
  test('abonelik yoksa, aktifse (iptal bildirimi yoksa) ve bilinmeyen durumda şerit yok', () => {
    assert.equal(subscriptionStrip(null, { canExport: true, policy: OFF, now }), null);
    assert.equal(strip({ status: 'active' }), null);
    assert.equal(strip({ status: 'active', renewal_at: '2026-12-01T00:00:00Z' }), null);
    assert.equal(strip({ status: 'bilinmeyen' }), null);
  });

  test('deneme: takvim günüyle kalan gün; tarih yoksa genel metin; bağlantı yok', () => {
    const s = strip({ status: 'trialing', trial_ends_at: '2026-11-07T12:00:00Z' });
    assert.equal(s.state, 'trialing');
    assert.equal(s.tone, 'info');
    assert.equal(s.message, 'Deneme sürenizin bitmesine 7 gün kaldı.');
    assert.equal(s.exportLink, false);
    assert.equal(strip({ status: 'trialing' }).message, 'Ofisiniz deneme sürümünde.');
    assert.equal(trialDaysLeft('geçersiz', now), null);
  });

  test('deneme: "bugün bitiyor" yalnız gerçekten bugün (İstanbul) bitiyorsa', () => {
    // 31.10 23:30 İstanbul'da bitiyor, şu an 15:00
    assert.equal(strip({ status: 'trialing', trial_ends_at: '2026-10-31T20:30:00Z' }).message, 'Deneme süreniz bugün bitiyor.');
    // Ertesi gün 00:30 İstanbul: bugün değil, 1 gün
    assert.equal(strip({ status: 'trialing', trial_ends_at: '2026-10-31T21:30:00Z' }).message, 'Deneme sürenizin bitmesine 1 gün kaldı.');
  });

  test('biten deneme: "bugün bitiyor" DEĞİL; kısıt vaat etmeyen nötr metin (kalıcı olarak bugün bitiyor hatası yok)', () => {
    for (const ended of ['2026-10-31T11:59:00Z', '2026-10-30T00:00:00Z', '2026-06-01T00:00:00Z']) {
      const s = strip({ status: 'trialing', trial_ends_at: ended });
      assert.equal(s.state, 'trial_ended', ended);
      assert.equal(s.title, 'Deneme süresi sona erdi');
      assert.equal(
        s.message,
        'Deneme süreniz sona erdi. Aboneliğinizle ilgili KARAYS sizinle iletişime geçecek; dilerseniz siz de KARAYS ile iletişime geçebilirsiniz.',
      );
      assert.doesNotMatch(s.message, /bugün|kısıt|askı|salt okunur|kapan/i);
      assert.equal(s.tone, 'info');
      assert.equal(s.exportLink, false);
      assert.equal(trialDaysLeft(ended, now), null);
      assert.equal(trialEnded(ended, now), true);
    }
    assert.equal(trialEnded(null, now), false);
  });

  test('ödeme gecikmesi, politika kapalı: ek süre ayardan; kısıtlama, kesinti ya da kapanma söylenmez', () => {
    // Gecikme 29.10'da başladı → ek süre 05.11'de biter → 5 gün
    const s = strip({ status: 'past_due', updated_at: '2026-10-29T07:00:00Z' });
    assert.deepEqual([s.state, s.tone, s.title, s.exportLink, s.policy], ['past_due_grace', 'warning', 'Ödeme bekleniyor', false, 'D-04']);
    assert.equal(s.message, 'Aboneliğinizin ödemesi gecikti. Ödeme için 5 gün ek süreniz var (5 Kasım 2026 tarihine kadar). Lütfen ödemeyi tamamlayın.');
    // Ayar değişince gün de değişir
    assert.match(say({ status: 'past_due', updated_at: '2026-10-29T07:00:00Z' }, { ...OFF, paid_grace_days: 12 }).message, /10 gün ek süreniz var \(10 Kasım 2026 tarihine kadar\)/);
    // Başlangıç: dönem sonu, yoksa iptal, yoksa satırın son değişimi
    assert.match(strip({ status: 'past_due', renewal_at: '2026-10-29T07:00:00Z', updated_at: '2026-10-31T06:00:00Z' }).message, /5 gün ek süreniz var/);
    assert.match(strip({ status: 'past_due', cancelled_at: '2026-10-30T07:00:00Z', updated_at: '2026-10-31T06:00:00Z' }).message, /6 gün ek süreniz var/);
    assert.match(strip({ status: 'past_due', started_at: '2026-10-31T06:00:00Z' }).message, /7 gün ek süreniz var/);
    const over = strip({ status: 'past_due', updated_at: '2026-10-23T09:00:00Z' });
    assert.deepEqual([over.state, over.tone, over.title, over.exportLink], ['past_due_overdue', 'danger', 'Ödeme gecikti', false]);
    assert.equal(over.message, 'Ödeme için tanınan 7 günlük ek süre doldu. Verileriniz otomatik olarak silinmez. Lütfen ödemeyi en kısa sürede tamamlayın.');
    for (const x of [s, over]) {
      assertNoPromises(x);
      assert.doesNotMatch(x.message, RESTRICTION);
    }
  });

  test('dönemi süren gecikme: dönem sonuna kadarki günler ek süre sayılmaz; kesinti yalnız politika açıkken söylenir', () => {
    const fields = { status: 'past_due', renewal_at: '2026-11-04T07:00:00Z', updated_at: '2026-10-31T06:00:00Z' };
    assert.equal(
      say(fields, ON).message,
      'Aboneliğinizin ödemesi gecikti. Abonelik döneminiz 4 Kasım 2026 tarihine kadar sürüyor; ardından 7 gün ek süreniz olur (11 Kasım 2026 tarihine kadar). O güne kadar site ve panel çalışmaya devam eder. Kesinti yaşamamak için ödemeyi tamamlayın.',
    );
    const off = say(fields, OFF);
    assert.equal(off.message, 'Aboneliğinizin ödemesi gecikti. Abonelik döneminiz 4 Kasım 2026 tarihine kadar sürüyor; ardından ödeme için 7 gün ek süreniz olur (11 Kasım 2026 tarihine kadar). Lütfen ödemeyi tamamlayın.');
    assert.doesNotMatch(off.message, RESTRICTION);
    assert.doesNotMatch(say({ ...fields, renewal_at: '2026-12-02T07:00:00Z' }, OFF).message, /39/);
    // Ek süresiz ayar: gün yazılmaz
    assert.equal(say(fields, { ...ON, paid_grace_days: 0 }).message, 'Aboneliğinizin ödemesi gecikti. Abonelik döneminiz 4 Kasım 2026 tarihine kadar sürüyor. O güne kadar site ve panel çalışmaya devam eder. Kesinti yaşamamak için ödemeyi tamamlayın.');
    assert.doesNotMatch(say({ ...fields, renewal_at: '2026-10-29T07:00:00Z' }, { ...OFF, paid_grace_days: 0 }).message, /0 gün|ek süre/);
  });

  test('gün sınırları veritabanındaki hesapla aynı: bitiş anından sayılan 24 saatlik günler', () => {
    const sql = readFileSync(new URL('../../supabase/pending/20261207000001_subscription_entitlements.sql', import.meta.url), 'utf8');
    assert.ok(sql.includes('days_over := floor(extract(epoch from (now() - anchor)) / 86400)::integer + 1;'));
    assert.ok(sql.includes("if v_rule = 'paid' and days_over <= v_grace then phase := 'grace';"));
    assert.ok(sql.includes('anchor := coalesce(v_sub.renewal_at, v_sub.cancelled_at, v_sub.updated_at)'));
    const phase = (anchor, at, grace) => (anchor > at ? 'full' : Math.floor((at - anchor) / 86_400_000) + 1 <= grace ? 'grace' : 'over');
    const states = { full: 'cancel', grace: 'past_due_grace', over: 'past_due_overdue' };
    // Gün ortası, gece yarısından hemen önce ve sonra (İstanbul)
    for (const end of ['2026-10-20T12:00:00Z', '2026-10-20T20:59:59Z', '2026-10-20T21:00:01Z']) {
      for (const grace of [1, 7, 20]) {
        for (const days of [0, 1, grace - 1, grace, grace + 1]) {
          for (const ms of [-1, 0, 1]) {
            const at = new Date(Date.parse(end) + days * 86_400_000 + ms);
            const expected = phase(Date.parse(end), at.getTime(), grace);
            const s = strip({ status: 'past_due', renewal_at: end }, true, at, { ...OFF, paid_grace_days: grace });
            if (expected === 'full') assert.match(s.message, /tarihine kadar sürüyor/);
            else assert.equal(s.state, states[expected], `${end} +${days}g ${ms}ms, ek süre ${grace}`);
            assert.equal(say({ status: 'cancelled', renewal_at: end }, OFF, at).state, expected === 'full' ? 'cancel_scheduled' : 'period_ended');
          }
        }
      }
    }
    assert.match(strip({ status: 'past_due', renewal_at: '2026-10-24T12:30:00Z' }).message, /Ödeme için ek süreniz bugün sona eriyor\./);
  });

  test('iptal bildirildi, dönem sürüyor: kapalıyken yalnız dönem sonu, veri ve indirme; açıkken aşamalar ayardan', () => {
    const fields = { status: 'active', cancelled_at: '2026-10-20T10:00:00Z', renewal_at: '2026-11-15T09:00:00Z' };
    const off = say(fields, OFF);
    assert.deepEqual([off.state, off.tone, off.title, off.exportLink, off.policy], ['cancel_scheduled', 'warning', 'Abonelik iptal edildi', true, 'P1-C']);
    assert.equal(off.message, 'Aboneliğiniz 15 Kasım 2026 tarihinde sona erecek. Verileriniz otomatik olarak silinmez. Verilerinizi dilediğiniz zaman indirebilirsiniz.');
    assert.equal(
      say(fields, ON).message,
      'Aboneliğiniz 15 Kasım 2026 tarihinde sona erecek. O zamana kadar tüm özellikler açık kalır. Yenilemezseniz 7 gün ek süreniz olur (22 Kasım 2026 tarihine kadar), sonra panel kısıtlanır. Siteniz 15 Aralık 2026 tarihinde ziyaretçilere kapanır. Verileriniz otomatik olarak silinmez. Verilerinizi dilediğiniz zaman indirebilirsiniz.',
    );
    const other = say(fields, { enforced: true, paid_grace_days: 3, site_suspend_after_days: 20 }).message;
    assert.match(other, /3 gün ek süreniz olur \(18 Kasım 2026 tarihine kadar\).*Siteniz 5 Aralık 2026 tarihinde/);
    assert.match(say(fields, { ...ON, paid_grace_days: 0 }).message, /Yenilemezseniz bu tarihten sonra panel kısıtlanır\./);
    const noDate = strip({ status: 'active', cancelled_at: '2026-10-20T10:00:00Z' }, false);
    assert.equal(noDate.message, 'Aboneliğiniz ödenmiş dönemin sonunda sona erecek. Verileriniz otomatik olarak silinmez. Verilerinizin bir kopyası için ofis yöneticinizle görüşün.');
    assert.equal(noDate.exportLink, false);
    // Kapatılmış satırda dönem sürüyorsa bitti denmez; paket özelliklerinin açık kalacağı da söylenmez
    const closed = say({ status: 'cancelled', cancelled_at: '2026-10-17T10:00:00Z', renewal_at: '2027-01-01T09:00:00Z' }, ON);
    assert.match(closed.message, /^Aboneliğiniz 1 Ocak 2027 tarihinde sona erecek\. Yenilemezseniz/);
  });

  test('dönem bitti: bitiş günü, verinin silinmeyeceği ve indirme önerisi; kısıtlama ve gün sayısı yok', () => {
    const MESSAGE = 'Abonelik döneminiz 25 Ekim 2026 tarihinde sona erdi. Verileriniz otomatik olarak silinmez. Verilerinizin bir kopyasını indirmenizi öneririz.';
    for (const fields of [
      { status: 'active', cancelled_at: '2026-10-01T10:00:00Z', renewal_at: '2026-10-25T09:00:00Z' },
      { status: 'cancelled', cancelled_at: '2026-10-25T10:00:00Z' },
      { status: 'expired', renewal_at: '2026-10-25T10:00:00Z' },
    ]) {
      const s = strip(fields);
      assert.deepEqual([s.state, s.tone, s.title, s.exportLink, s.policy, s.message], ['period_ended', 'danger', 'Abonelik sona erdi', true, 'P1-C', MESSAGE]);
      // Aradan aylar geçse de metin askı ya da son gün söylemez
      assert.equal(strip(fields, true, new Date('2027-03-01T09:00:00Z')).message, MESSAGE);
    }
    // Bitiş günü satırda yoksa (ya da ilerideyse) gün uydurulmaz
    for (const fields of [{ status: 'expired', updated_at: '2026-10-31T08:00:00Z' }, { status: 'expired' }, { status: 'expired', renewal_at: '2027-01-01T00:00:00Z' }, { status: 'cancelled', updated_at: '2026-10-31T08:00:00Z' }])
      assert.match(strip(fields).message, /^Abonelik döneminiz sona erdi\. Verileriniz/);
    assert.match(strip({ status: 'expired', trial_ends_at: '2026-10-25T10:00:00Z' }).message, /^Deneme süreniz 25 Ekim 2026 tarihinde sona erdi\./);
  });

  test('politika kapalı ya da ayar okunamadı: hiçbir durumda kısıtlama söylenmez; okunamadıysa gün sayısı da yok', () => {
    const at = (days) => new Date(now.getTime() + days * 86_400_000).toISOString();
    for (const status of ['trialing', 'active', 'past_due', 'cancelled', 'expired']) {
      for (const days of [-90, -31, -30, -15, -14, -8, -7, -1, 0, 1, 20, null]) {
        for (const cancelled_at of [null, at(-3)]) {
          const end = days === null ? null : at(days);
          const fields = { status, cancelled_at, renewal_at: status === 'trialing' ? null : end, trial_ends_at: status === 'trialing' ? end : null, updated_at: at(-2) };
          for (const policy of [OFF, null]) {
            const s = say(fields, policy);
            if (!s) continue;
            assert.doesNotMatch(`${s.title} ${s.message}`, RESTRICTION, JSON.stringify(fields));
            assert.doesNotMatch(s.message, /null|NaN|undefined/);
            assertNoPromises(s);
            // Deneme sayacı ayardan değil, satırdaki tarihten gelir
            if (!policy && status !== 'trialing') assert.doesNotMatch(s.message, /\d+ gün|ek süre/, JSON.stringify(fields));
          }
        }
      }
    }
    assert.equal(say({ status: 'past_due', renewal_at: '2026-11-04T07:00:00Z' }, null).message, 'Aboneliğinizin ödemesi gecikti. Abonelik döneminiz 4 Kasım 2026 tarihine kadar sürüyor. Lütfen ödemeyi tamamlayın.');
  });

  test('gün sayıları kodda sabit değil; panel ayarı org_entitlement ile okur', () => {
    const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    for (const f of ['subscription-strip', 'entitlement-notice', 'term-rules']) assert.doesNotMatch(read(`src/modules/billing/${f}.ts`).replace(/\/\*[\s\S]*?\*\//g, ''), /\b(7|14|30)\b/, f);
    assert.match(read('src/app/admin/(panel)/layout.tsx'), /subscriptionStrip\(subscription, \{ canExport, policy: entitlement \}\)/);
  });

  test('"Verilerinizi indirin" yalnız dışa aktarma yetkisiyle; yetkisize yönetici yönlendirmesi', () => {
    for (const status of ['cancelled', 'expired']) {
      const yes = strip({ status, updated_at: '2026-10-30T00:00:00Z' }, true);
      assert.equal(yes.exportLink, true);
      const no = strip({ status, updated_at: '2026-10-30T00:00:00Z' }, false);
      assert.equal(no.exportLink, false);
      assert.match(no.message, /ofis yöneticinizle görüşün/);
    }
    assert.equal(EXPORT_HREF, '/admin/ayarlar#veri-disa-aktarma');
  });

  test('abonelik sayfasındaki "İptal" satırı şeritle çelişmez: dönem geçmişse sona ermiştir', () => {
    const cut = '2026-10-10T10:00:00Z';
    for (const [fields, text] of [
      [{ status: 'active', cancelled_at: cut, renewal_at: '2026-10-31T12:00:01Z' }, 'Dönem sonunda sona erecek'],
      [{ status: 'active', cancelled_at: cut, renewal_at: '2026-10-31T12:00:00Z' }, 'Sona erdi'],
      [{ status: 'active', cancelled_at: cut }, 'Dönem sonunda sona erecek'],
      [{ status: 'cancelled', cancelled_at: cut, renewal_at: '2026-12-01T00:00:00Z' }, 'Dönem sonunda sona erecek'],
      [{ status: 'cancelled', cancelled_at: cut, renewal_at: '2026-10-20T00:00:00Z' }, 'Sona erdi'],
      [{ status: 'cancelled', cancelled_at: cut }, 'Sona erdi'],
      [{ status: 'expired', cancelled_at: cut, renewal_at: '2026-12-01T00:00:00Z' }, 'Sona erdi'],
    ]) {
      assert.equal(cancellationText(row(fields), now), text, JSON.stringify(fields));
      assert.equal(strip(fields).state, text === 'Sona erdi' ? 'period_ended' : 'cancel_scheduled', JSON.stringify(fields));
    }
    assert.equal(cancellationText(row({ status: 'past_due', cancelled_at: cut, renewal_at: '2026-10-29T00:00:00Z' }), now), 'Sona erdi');
    assert.equal(cancellationText(row({ status: 'active', renewal_at: '2026-10-20T00:00:00Z' }), now), null, 'iptal bildirimi yoksa satır yok');
    assert.match(readFileSync(new URL('../../src/app/admin/(panel)/abonelik/page.tsx', import.meta.url), 'utf8'), /cancellationText\(sub\)/);
  });

  test('müşteriye görünür taslak işareti yok; her şeridin dayandığı karar policy alanında', () => {
    const cases = [
      [{ status: 'trialing', trial_ends_at: '2026-11-07T12:00:00Z' }, 'D-03'],
      [{ status: 'trialing', trial_ends_at: '2026-10-01T00:00:00Z' }, 'D-03'],
      [{ status: 'past_due', updated_at: '2026-10-30T00:00:00Z' }, 'D-04'],
      [{ status: 'active', cancelled_at: '2026-10-30T00:00:00Z' }, 'P1-C'],
      [{ status: 'cancelled', cancelled_at: '2026-10-30T00:00:00Z' }, 'P1-C'],
    ];
    for (const [fields, policy] of cases) {
      const s = strip(fields);
      assert.equal(s.policy, policy, fields.status);
      assert.equal('draft' in s, false);
      assert.doesNotMatch(`${s.title} ${s.message}`, /taslak|D-0\d|P1-C/i);
    }
  });

  test('takvim günü İstanbul saatine göre', () => {
    // 31.10 23:59 İstanbul ve 01.11 00:01 İstanbul farklı günler
    assert.equal(calendarDay(new Date('2026-10-31T21:01:00Z')) - calendarDay(new Date('2026-10-31T20:59:00Z')), 1);
  });
});
