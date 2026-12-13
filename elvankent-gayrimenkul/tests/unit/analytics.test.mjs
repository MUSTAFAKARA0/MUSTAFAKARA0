/**
 * P2-E · Analitik yardımcıları (birim): dönem çözümü (İstanbul günü, 366 gün sınırı), CSV formül kaçışı (gizlenmiş
 * başlangıçlar dahil), devir kaydı metni (eski üye / sistem) ve küçük örneklem gösterimi.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePeriod, daysBetween, pct } from '@/modules/crm/analytics-period';
import { csvCell } from '@/modules/export/csv';
import { assignmentText, actorText, readAssignment } from '@/modules/crm/assignment';

describe('AN-U dönem', () => {
  const asOf = new Date('2026-11-30T21:30:00Z'); // İstanbul 1 Aralık 00:30
  test('hazır dönem İstanbul gününe göre', () => {
    const { period } = resolvePeriod({}, asOf);
    assert.deepEqual(period, { from: '2026-11-02', to: '2026-12-01', preset: 30, days: 30 });
    assert.equal(resolvePeriod({ donem: '7' }, asOf).period.from, '2026-11-25');
    assert.equal(resolvePeriod({ donem: '365' }, asOf).period.from, '2025-12-02');
    assert.equal(resolvePeriod({ donem: '14' }, asOf).period.preset, 30, 'tanımsız hazır dönem → 30');
  });
  test('özel aralık: 366 gün, ters aralık, bugünden sonrası kırpılır', () => {
    assert.equal(resolvePeriod({ bas: '2025-12-01', bit: '2026-12-01' }, asOf).period.days, 366);
    assert.match(resolvePeriod({ bas: '2025-11-30', bit: '2026-12-01' }, asOf).error, /366/);
    assert.match(resolvePeriod({ bas: '2026-11-10', bit: '2026-11-01' }, asOf).error, /Başlangıç/);
    assert.equal(resolvePeriod({ bas: '2026-11-20', bit: '2027-01-01' }, asOf).period.to, '2026-12-01');
    assert.match(resolvePeriod({ bas: 'x', bit: '2026-11-01' }, asOf).error, /geçersiz/);
    assert.equal(daysBetween('2026-12-31', '2027-01-01'), 2, 'yıl geçişi');
  });
});

describe('AN-U CSV formül kaçışı', () => {
  for (const v of ['=1+1', '+5', '-2', '@SUM(A1)', ' =1+1', '\t=1', '\n=1', '\r@x', '  +HYPERLINK("x")', ' =1', '​=1']) {
    test(`kaçışlı: ${JSON.stringify(v)}`, () => {
      const out = csvCell(v);
      assert.ok(out.startsWith("'") || out.startsWith(`"'`), `${JSON.stringify(v)} → ${out}`);
    });
  }
  test('normal metin ve sayı değişmez', () => {
    assert.equal(csvCell('Ayşe Yılmaz'), 'Ayşe Yılmaz');
    assert.equal(csvCell(12), '12');
    assert.equal(csvCell('a;b'), '"a;b"');
  });
});

describe('AN-U devir metni', () => {
  const names = new Map([
    ['u1', 'Ayşe'],
    ['u2', 'Mehmet'],
  ]);
  const nameOf = (id) => names.get(id);
  test('üç işlem türü ve eski üye', () => {
    const t = (m) => assignmentText(readAssignment('system', { event: 'assignment', ...m }), nameOf);
    assert.equal(t({ action: 'initial', from: null, to: 'u1' }), 'Talep atandı: Ayşe');
    assert.equal(t({ action: 'transfer', from: 'u1', to: 'u2' }), 'Sorumluluk devredildi: Ayşe → Mehmet');
    assert.equal(t({ action: 'unassign', from: 'u9', to: null }), 'Atama kaldırıldı: Eski üye');
  });
  test('sistem ve sahte biçimler', () => {
    assert.equal(actorText(null, 'system', nameOf), 'İşlemi yapan: Sistem');
    assert.equal(actorText('u2', 'user', nameOf), 'İşlemi yapan: Mehmet');
    assert.equal(readAssignment('note', { event: 'assignment', action: 'transfer' }), null, 'yalnız sistem türü');
    assert.equal(readAssignment('system', { event: 'assignment', action: 'hack' }), null);
    assert.equal(readAssignment('system', {}), null, 'anonimleştirilmiş (üst veri boş)');
  });
});

describe('AN-U küçük örneklem', () => {
  test('oran NULL → gösterilmez', () => {
    assert.equal(pct({ num: 3, den: 4, rate: null }), null);
    assert.equal(pct({ num: 5, den: 9, rate: 0.5556 }), '%55,6');
    assert.equal(pct({ num: 1, den: 9, rate: 0.1111 }), '%11,1');
    assert.equal(pct({ num: 0, den: 6, rate: 0 }), '%0,0');
  });
});
