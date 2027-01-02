/** DA-01 · Girişten sonraki dönüş adresi yalnız site içinde kalır. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localPath } from '@/lib/local-path';

test('DA-01 çözülen yol site içi kalır, köke inen ya da başka ana makineye giden adres boş döner', () => {
  for (const v of ['/admin/..//ornek.test', '/admin/../..//ornek.test/x', '/admin/%2e%2e//ornek.test', '/admin/.%2E//ornek.test', '//ornek.test', 'https://ornek.test', '/admin/\t..//ornek.test', '/admin/../../kvkk', ''])
    assert.doesNotMatch(localPath(v), /^\/(admin|platform|onizleme)(\/|$)/, v);
  for (const v of ['/admin', '/admin/ilanlar?q=a//b&x=..', '/admin/ilanlar/1#foto', '/platform/musteriler', '/onizleme/x']) assert.match(localPath(v), /^\/(admin|platform|onizleme)(\/|$)/, v);
});
