/**
 * P2-C2 · Takvim tarih hesapları ve sabah özeti e-postası (saf fonksiyonlar).
 *
 *   CA-01  gün / hafta / ay / liste aralıkları; hafta Pazartesi başlar; ay tam haftalar; ay ve yıl geçişi; artık yıl
 *   CA-02  yerel gün sınırı (İstanbul +03:00): aralık sorgu sınırları UTC 21:00
 *   CA-03  adres çubuğu süzgeçleri: geçersiz tarih (31 Şubat), bilinmeyen görünüm / tür / durum, prototip anahtarı, geçersiz kimlik
 *   CA-04  çakışma: yalnız aynı danışmanın üst üste binen ETKİN randevuları (görev, iptal, farklı danışman, uç uca değil)
 *   MD-01  e-posta yalnız sayı ve ofis adı içerir; HTML kaçışı; görev paketi yoksa görev satırı yok; boş özet gönderilmez
 *   MD-02  veritabanı yanıtı doğrulanır (negatif / sayı olmayan / dizi → gönderilmez)
 *   MD-03  gönderim yalnız MORNING_DIGEST_ENABLED=1 iken açık sayılır (boş, 0, true kapalıdır)
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, calendarRange, isLocalDay, markConflicts, parseCalendarParams, startOfWeek, weekdayIndex } from '@/modules/crm/calendar-schema';
import { buildMorningDigestEmail, digestIsEmpty, morningDigestSending, parseDigestCounts } from '@/modules/notifications/morning-digest';

describe('CA takvim', () => {
  test('CA-01 aralıklar ve geçişler', () => {
    assert.equal(weekdayIndex('2026-12-14'), 0, '14 Aralık 2026 Pazartesi');
    assert.equal(startOfWeek('2026-12-20'), '2026-12-14', 'Pazar → önceki Pazartesi');
    const w = calendarRange('hafta', '2026-12-31');
    assert.deepEqual([w.from, w.to], ['2026-12-28', '2027-01-04'], 'yıl geçen hafta');
    assert.equal(w.days.length, 7);
    const m = calendarRange('ay', '2026-12-15');
    assert.equal(m.from, '2026-11-30');
    assert.equal(m.to, '2027-01-04');
    assert.equal(m.days.length % 7, 0, 'tam haftalar');
    assert.deepEqual([m.prev, m.next], ['2026-11-15', '2027-01-15']);
    assert.equal(addMonths('2027-01-31', 1), '2027-02-28', 'ay sonu taşmaz');
    assert.equal(addMonths('2028-01-31', 1), '2028-02-29', 'artık yıl');
    assert.equal(addMonths('2027-01-15', -1), '2026-12-15', 'geriye yıl geçişi');
    const feb = calendarRange('ay', '2027-02-10');
    assert.equal(feb.days.length, 28, 'Şubat 2027 Pazartesi başlar, 4 tam hafta');
    const d = calendarRange('gun', '2026-12-31');
    assert.deepEqual([d.from, d.to, d.prev, d.next], ['2026-12-31', '2027-01-01', '2026-12-30', '2027-01-01']);
    const l = calendarRange('liste', '2026-12-25');
    assert.equal(l.days.length, 14);
  });

  test('CA-02 İstanbul gün sınırı', () => {
    const d = calendarRange('gun', '2027-01-01');
    assert.equal(d.startIso, '2026-12-31T21:00:00.000Z');
    assert.equal(d.endIso, '2027-01-01T21:00:00.000Z');
  });

  test('CA-03 süzgeç doğrulaması', () => {
    const now = new Date('2026-12-13T22:30:00Z'); // yerel 14 Aralık 01:30
    assert.deepEqual(parseCalendarParams({}, now), { view: 'hafta', day: '2026-12-14', kind: 'hepsi', state: 'aktif', assignee: undefined });
    for (const bad of ['2027-02-31', '2027-13-01', '1999-12-31', 'x', '2027-2-1']) assert.equal(isLocalDay(bad), false, bad);
    const p = parseCalendarParams({ gorunum: 'constructor', tarih: '2027-02-31', tur: '__proto__', durum: 'toString', danisman: "' or 1=1" }, now);
    assert.deepEqual(p, { view: 'hafta', day: '2026-12-14', kind: 'hepsi', state: 'aktif', assignee: undefined });
    const q = parseCalendarParams(
      { gorunum: ['ay', 'gun'], tarih: '2028-02-29', tur: 'gorev', durum: 'iptal', danisman: '0f0e7d5a-1b2c-4d3e-8f90-123456789abc' },
      now,
    );
    assert.deepEqual(q, { view: 'ay', day: '2028-02-29', kind: 'gorev', state: 'iptal', assignee: '0f0e7d5a-1b2c-4d3e-8f90-123456789abc' });
    assert.equal(parseCalendarParams({ danisman: 'ben' }, now).assignee, 'ben');
  });

  test('CA-04 çakışma', () => {
    const base = {
      allDay: false,
      title: 'x',
      status: 'confirmed',
      assigneeName: null,
      customerId: null,
      customerName: null,
      leadId: null,
      propertyId: null,
      propertyLabel: null,
      version: null,
      updatedAt: '',
      durationMinutes: 30,
      priority: null,
      conflict: false,
    };
    const ev = (id, start, end, extra = {}) => ({ ...base, kind: 'appointment', id, start, end, state: 'upcoming', assignedTo: 'u1', ...extra });
    const out = markConflicts([
      ev('a', '2027-01-05T07:00:00Z', '2027-01-05T08:00:00Z'),
      ev('b', '2027-01-05T07:30:00Z', '2027-01-05T08:30:00Z'),
      ev('c', '2027-01-05T08:30:00Z', '2027-01-05T09:00:00Z'), // b ile uç uca: çakışma değil
      ev('d', '2027-01-05T07:15:00Z', '2027-01-05T07:45:00Z', { assignedTo: 'u2' }),
      ev('e', '2027-01-05T07:15:00Z', '2027-01-05T07:45:00Z', { state: 'cancelled' }),
      ev('f', '2027-01-05T07:15:00Z', '2027-01-05T07:15:00Z', { kind: 'task' }),
    ]);
    assert.deepEqual(
      out.filter((e) => e.conflict).map((e) => e.id),
      ['a', 'b'],
    );
  });
});

describe('MD sabah özeti', () => {
  const counts = {
    org: 'Deneme <Emlak> & Ofis',
    tasks_enabled: true,
    overdue_tasks: 2,
    today_tasks: 3,
    priority_tasks: 1,
    today_appointments: 4,
    new_leads: 5,
    follow_ups: 0,
  };

  test('MD-01 içerik: yalnız sayılar, kaçış, bağlantı', () => {
    const m = buildMorningDigestEmail(counts, { siteUrl: 'https://karays.com/', localDate: '2027-01-05' });
    assert.match(m.subject, /2 geciken görev/);
    assert.ok(m.html.includes('Deneme &lt;Emlak&gt; &amp; Ofis'), 'HTML kaçışı');
    assert.ok(!m.html.includes('<Emlak>'));
    assert.ok(m.html.includes('https://karays.com/admin/bugun'));
    assert.ok(m.text.includes('Geciken görev: 2') && m.text.includes('Bugünkü randevu: 4') && m.text.includes('Yeni müşteri talebi: 5'));
    assert.doesNotMatch(m.text + m.html, /\b0?5\d{2}[\s-]?\d{3}/, 'telefon yok');
    const starter = buildMorningDigestEmail({ ...counts, tasks_enabled: false }, { siteUrl: 'https://karays.com', localDate: '2027-01-05' });
    assert.ok(!starter.text.includes('Geciken görev') && !starter.text.includes('Bugünkü görev'), 'görev paketi yoksa görev satırı yok');
    assert.equal(digestIsEmpty({ ...counts, overdue_tasks: 0, today_tasks: 0, priority_tasks: 0, today_appointments: 0, new_leads: 0 }), true);
    assert.equal(digestIsEmpty(counts), false);
  });

  test('MD-02 veritabanı yanıtı doğrulaması', () => {
    assert.equal(parseDigestCounts(null), null);
    assert.equal(parseDigestCounts([]), null);
    assert.equal(parseDigestCounts({ ...counts, new_leads: -1 }), null);
    assert.equal(parseDigestCounts({ ...counts, today_tasks: 'çok' }), null);
    const ok = parseDigestCounts({ ...counts, org: '', extra: 'x', today_tasks: 2.7, new_leads: 1e9 });
    assert.equal(ok.org, 'Ofisiniz');
    assert.equal(ok.today_tasks, 2);
    assert.equal(ok.new_leads, 9999);
    assert.ok(!('extra' in ok));
  });

  test('MD-03 gönderim ayarı', (t) => {
    const before = process.env.MORNING_DIGEST_ENABLED;
    t.after(() => (before === undefined ? delete process.env.MORNING_DIGEST_ENABLED : (process.env.MORNING_DIGEST_ENABLED = before)));
    for (const [value, open] of [['', false], ['0', false], ['true', false], ['1', true]]) {
      process.env.MORNING_DIGEST_ENABLED = value;
      assert.equal(morningDigestSending(), open, value);
    }
    delete process.env.MORNING_DIGEST_ENABLED;
    assert.equal(morningDigestSending(), false);
  });
});
