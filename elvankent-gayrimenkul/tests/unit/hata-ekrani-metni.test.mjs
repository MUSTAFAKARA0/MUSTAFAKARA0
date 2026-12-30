// Hata ekranı bilemeyeceği sözü vermez: işlemin sonucunu kontrol etmeyi söyler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('site ve panel hata ekranı: "etkilenmedi" yazmaz, işlemi kontrol etmeyi ve yeniden denemeyi söyler', () => {
  for (const p of ['src/app/t/[tenant]/error.tsx', 'src/components/common/panel-error.tsx']) {
    const src = readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /etkilenmedi/, p);
    assert.match(src, /tamamlandığını kontrol edin/, p);
    assert.match(src, /Tekrar dene/, p);
  }
});
