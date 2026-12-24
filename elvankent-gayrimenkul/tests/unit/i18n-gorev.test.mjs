/**
 * Dil paketi P6: takvim, randevular ve görevler (panel dili).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { GOREV } from '@/i18n/tr/panel/gorev';
import { TAKVIM } from '@/i18n/tr/panel/takvim';
import { TAKVIM_KAYDI } from '@/i18n/tr/panel/takvim-kaydi';
import { formatDayMonth, formatFullDay, formatLongDay, formatMonthYear, formatWeekdayName } from '@/lib/format';
import { zodHatasi } from '@/lib/zod-tr';
import { assigneeField } from '@/modules/crm/task-actions';
import { assertTaskDb } from '@/modules/crm/tasks';
import { CALENDAR_VIEW_LABELS, CALENDAR_VIEWS } from '@/modules/crm/calendar-schema';
import { formatDue, makeTaskInputSchema, REMINDER_OPTIONS, taskInputSchema, TASK_FIELD_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '@/modules/crm/tasks-schema';
import { toActionFailure } from '@/platform/actions';

const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;

describe('I18N-G son tarih ve gün biçimleri', () => {
  const now = new Date('2026-12-14T09:00:00Z');
  const son = (dueAt, allDay, t) => formatDue({ dueAt, allDay }, now, t);
  test('Türkçe metin değişmez; İngilizcede aynı gün ve saat', () => {
    for (const [dueAt, allDay, tr, ing] of [
      ['2026-12-14T11:30:00Z', false, 'Bugün 14:30', 'Today, 14:30'],
      ['2026-12-13T21:00:00Z', true, 'Bugün', 'Today'],
      ['2026-12-14T21:00:00Z', true, 'Yarın', 'Tomorrow'],
      ['2026-12-13T06:00:00Z', false, 'Dün 09:00', 'Yesterday, 09:00'],
      ['2026-12-20T21:30:00Z', false, '21 Ara 00:30', '21 Dec, 00:30'],
      ['2026-12-20T21:00:00Z', true, '21 Ara', '21 Dec'],
    ]) assert.deepEqual([son(dueAt, allDay), son(dueAt, allDay, en(GOREV))], [tr, ing]);
    assert.equal(son(null, false), null);
  });
  test('takvim başlıkları: günün öğlesi her iki dilde aynı güne düşer', () => {
    const d = new Date('2026-12-14T12:00:00Z');
    const hepsi = (l) => [formatDayMonth, formatWeekdayName, formatLongDay, formatFullDay, formatMonthYear].map((f) => f(d, l));
    assert.deepEqual(hepsi(), ['14 Ara', 'Pzt', '14 Aralık Pazartesi', '14 Aralık 2026 Pzt', 'Aralık 2026']);
    assert.deepEqual(hepsi('en'), ['14 Dec', 'Mon', 'Monday 14 December', 'Mon, 14 December 2026', 'December 2026']);
  });
});

describe('I18N-G görev şeması ve etiketleri', () => {
  const ileti = (dil, v) => {
    const r = makeTaskInputSchema(ceviriciSunucu(GOREV, dil)).safeParse(v, { error: zodHatasi(ceviriciSunucu(DOGRULAMA, dil)) });
    return Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path[0], i.message]));
  };
  test('aynı girişler reddedilir; ileti istenen dildedir', () => {
    for (const v of [{ title: ' ' }, { title: 'a'.repeat(121) }, { title: 'a', notes: 'x'.repeat(2001) }, { title: 'a', dueDate: '2026-02-31' }, { title: 'a', dueTime: '10:00' }, { title: 'a', reminder: '30' }, { title: 'a', priority: 'x' }, { title: 'a', assignedTo: 'x' }, { title: 'a', reminder: 'x' }, {}]) {
      const [tr, ing] = [ileti('tr', v), ileti('en', v)];
      assert.ok(Object.keys(tr).length > 0);
      assert.deepEqual(Object.keys(ing), Object.keys(tr));
      for (const m of Object.values(ing)) assert.doesNotMatch(m, TURKCE);
    }
    assert.equal(ileti('tr', { title: '' }).title, 'Görev başlığı yazın.');
    assert.equal(ileti('en', { title: '' }).title, 'Enter a title for the task.');
    assert.equal(taskInputSchema.safeParse({ title: 'a', dueTime: '10:00' }).error.issues[0].message, 'Saat için tarih de seçin.');
  });
  test('Türkçe etiketler aynı; her hatırlatma seçeneğinin ve görünümün adı var', () => {
    assert.deepEqual(TASK_PRIORITY_LABELS, { high: 'Yüksek', normal: 'Normal', low: 'Düşük' });
    assert.deepEqual(TASK_STATUS_LABELS, { open: 'Açık', done: 'Tamamlandı', cancelled: 'İptal' });
    assert.deepEqual(TASK_FIELD_LABELS, { title: 'Başlık', notes: 'Not', dueDate: 'Son tarih', dueTime: 'Saat', reminder: 'Hatırlatma', priority: 'Öncelik', assignedTo: 'Sorumlu' });
    assert.deepEqual(CALENDAR_VIEW_LABELS, { gun: 'Gün', hafta: 'Hafta', ay: 'Ay', liste: 'Liste' });
    for (const r of REMINDER_OPTIONS) for (const t of [ceviriciSunucu(GOREV, 'tr'), en(GOREV)]) assert.ok(t(`hatirlatma.${r.value}`), r.value);
    for (const v of CALENDAR_VIEWS) assert.doesNotMatch(en(TAKVIM)(`gorunum.${v}`), TURKCE);
  });
  test('sorumlu alanı ve süre İngilizce', () => {
    const danisman = { userId: 'u', role: 'agent', scope: 'all', leadsRead: true, leadsCreate: true, leadsUpdate: true, packageReadable: true, packageWritable: true };
    assert.deepEqual(assigneeField(danisman, null, en(GOREV)), { kind: 'fixed', text: 'The task will be assigned to you' });
    const f = assigneeField(danisman, { assignedTo: 'x', createdBy: null, status: 'open', assigneeName: 'Ayşe Örnek' }, en(GOREV));
    assert.equal(f.text, 'Ayşe Örnek', 'kişi adı çevrilmez');
    assert.doesNotMatch(f.hint, TURKCE);
    assert.deepEqual([1, 1.5, 2].map((n) => en(TAKVIM_KAYDI)('saatSuresi', { n })), ['1 hr', '1.5 hrs', '2 hrs']);
  });
});

describe('I18N-G veritabanı iletisi', () => {
  const sonuc = (error, cevir) => {
    try {
      assertTaskDb(error);
    } catch (e) {
      return toActionFailure(e, cevir);
    }
  };
  test('işleme özel Türkçe açıklama: Türkçede aynen, İngilizcede sözlükten; kod değişmez', () => {
    for (const [message, hint] of [['invalid_task', 'Kapanmış görev düzenlenemez.'], ['forbidden_assignment', 'Görevi yalnız kendinize atayabilirsiniz.']]) {
      const e = { code: '22023', message, hint };
      assert.deepEqual([sonuc(e).error, sonuc(e).code], [hint, message]);
      assert.doesNotMatch(sonuc(e, en).error, TURKCE);
      assert.equal(sonuc(e, en).code, message);
    }
    assert.equal(sonuc({ code: 'P0002', message: 'not_found' }, en).code, 'not_found');
    assert.equal(sonuc(null), undefined);
  });
});
