import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

/** Gizli dosya alanı ya adlıdır (aria-label) ya da yanındaki düğmeyle açıldığı için ekran okuyucudan gizlidir (aria-hidden + sekme dışı). */
test('FI-01 her dosya alanının adı var ya da ekran okuyucudan gizli', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
  const inputs = files.flatMap((f) =>
    [...readFileSync(`src/${f}`, 'utf8').matchAll(/<input\b(?:(?!\/>)[\s\S])*?type="file"[\s\S]*?\/>/g)].map((m) => ({ f, html: m[0] })),
  );
  assert.ok(inputs.length >= 5, `beklenenden az dosya alanı: ${inputs.length}`);
  for (const { f, html } of inputs) {
    const hidden = /\baria-hidden(?!=\{false\}|="false")/.test(html) && /tabIndex=\{-1\}/.test(html);
    assert.ok(/aria-label(?:ledby)?=/.test(html) || hidden, `${f}: adsız dosya alanı`);
  }
});
