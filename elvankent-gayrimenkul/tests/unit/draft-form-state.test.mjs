// Site yönetimi › Ana Sayfa / Menü: özel kayıt yokken form açılır açılmaz "kaydedilmemiş" sayılmamalı.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { colorsToSave, draftFormState } from '../../src/components/site-editor/draft-form-state.ts';
import { sameValue } from '../../src/lib/same-value.ts';
import { PALETTES } from '../../src/theme-engine/palettes.ts';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const defaults = [
  { id: 'a', label: 'Satılık', visible: true },
  { id: 'b', label: 'Kiralık', visible: true },
];
const edited = [{ ...defaults[0], label: 'Satılık Evler' }, defaults[1]];

describe('SV-02 varsayılan düzende açılan form', () => {
  test('özel kayıt yok, değişiklik yok → kirli değil ama varsayılan olduğu gibi kaydedilebilir', () => {
    assert.deepEqual(draftFormState(defaults, null, defaults), { dirty: false, canSave: true });
  });
  test('özel kayıt yok, gerçek değişiklik → kirli; "Vazgeç" (varsayılana dönüş) temizler', () => {
    assert.deepEqual(draftFormState(edited, null, defaults), { dirty: true, canSave: true });
    assert.equal(draftFormState(structuredClone(defaults), null, defaults).dirty, false);
  });
  test('özel kayıt var → kayıtla aynıysa kaydedilecek bir şey yok, farklıysa kirli', () => {
    assert.deepEqual(draftFormState(edited, edited, defaults), { dirty: false, canSave: false });
    assert.deepEqual(draftFormState(defaults, edited, defaults), { dirty: true, canSave: true });
    // Boş liste de bir kayıttır; varsayılana düşmez
    assert.deepEqual(draftFormState([], [], defaults), { dirty: false, canSave: false });
  });
  test('formlar kirli durumunu kayıt yokluğuna bağlamaz; uyarı ve "Vazgeç" dirty, kaydet düğmesi canSave ile yönetilir', () => {
    const forms = read('src/components/site-editor/structure-forms.tsx');
    assert.doesNotMatch(forms, /\|\|\s*initial === null/);
    assert.equal(forms.match(/canSave=\{canSave\}/g)?.length, 2);
    const bar = read('src/components/site-editor/site-actions.tsx');
    assert.match(bar, /useDirtyGuard\(dirty\)/);
    assert.match(bar, /disabled=\{!dirty \|\| pending\} onClick=\{onReset\}/);
    assert.match(bar, /disabled=\{!canSave\} onClick=\{onSave\}/);
  });
  test('SV-05 taslağı olmayan ekranlar (KARAYS ayarları, ofis özellikleri) "taslağa kaydedin" demez', async () => {
    const bar = await turkceKaynak('src/components/site-editor/site-actions.tsx');
    const body = bar.slice(bar.indexOf('export function SaveBar'));
    // Taslak geçen her metin yalnız taslaklı formlarda (direct değilken) yazılır
    assert.match(body, /const text = direct\s+\? \{ dirty: 'Kaydedilmemiş değişiklikler var\.', short: 'Değişiklik yok', clean: 'Değişiklikler kaydedilince hemen geçerli olur\.' \}/);
    for (const p of ['src/components/platform/karay-forms.tsx', 'src/components/platform/site/features-form.tsx']) {
      const src = read(p);
      assert.match(src, /<SaveBar\s+direct\n/, p);
      assert.doesNotMatch(src, /taslağ/i, p);
    }
  });
  test('Header formunda "Vazgeç" düğme (cta) yazısını ve bağlantısını da ilk hâline döndürür', () => {
    assert.match(read('src/components/site-editor/structure-forms.tsx'), /setCtaOn\(Boolean\(initial\.cta\)\);\s*setCta\(startCta\);/);
  });
  test('renk formu kayıttan sonra kirli kalmaz: marka kaynağına dönüş ve koyu palet', () => {
    const clean = (form) => sameValue(colorsToSave(form), colorsToSave(colorsToSave(form)));
    const back = { mode: 'brand', scheme: 'light', preset: 'modern-green' }; // palet denendi, markaya dönüldü
    assert.deepEqual(colorsToSave(back), { mode: 'brand', scheme: 'light' });
    assert.ok(clean(back));
    const dark = PALETTES.find((p) => p.scheme === 'dark');
    const form = { mode: 'preset', scheme: 'light', preset: dark.id };
    assert.equal(colorsToSave(form).scheme, 'dark');
    assert.ok(clean(form));
    assert.equal(sameValue(colorsToSave(form), colorsToSave(back)), false); // gerçek değişiklik yakalanır
    assert.match(read('src/components/site-editor/appearance-forms.tsx'), /const dirty = !sameValue\(colorsToSave\(colors\), colorsToSave\(initial\)\)/);
  });
  test('özellik formu anahtar sırasına duyarlı karşılaştırma yapmaz (varsayılana alıp geri açınca kirli kalmaz)', () => {
    const code = read('src/components/platform/site/features-form.tsx');
    assert.match(code, /const dirty = !sameValue\(values, initial\)/);
  });
});
