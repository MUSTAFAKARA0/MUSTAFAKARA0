/**
 * KARAYS bilgi / demo formu alan kuralları: tek satırlık alanlar tek satıra iner, e-posta geçerli biçimde olmalıdır,
 * e-posta bağlantısı adresi kodlayarak yazar.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { karayLeadFields } from '@/lib/karay-lead-fields';
import { mailtoHref } from '@/lib/contact-links';

const schema = z.object(karayLeadFields);
const base = { fullName: 'Ayşe Örnek', email: 'ayse@ornek.test', company: '', city: '' };
const parse = (o) => schema.safeParse({ ...base, ...o });

describe('KARAYS formu', () => {
  test('KL-01 ad, ofis ve şehir tek satıra iner; form bu kuralları kullanır', () => {
    const d = parse({ fullName: ' Ayşe\r\nÖrnek ', company: 'Örnek\nEmlak', city: 'An\tkara' }).data;
    assert.deepEqual([d.fullName, d.company, d.city], ['Ayşe Örnek', 'Örnek Emlak', 'An kara']);
    assert.match(readFileSync(new URL('../../src/app/actions/karay.ts', import.meta.url), 'utf8'), /\.\.\.makeKarayLeadFields\(t\),/);
    assert.equal(parse({ fullName: '\n a \n' }).success, false);
  });
  test('KL-02 e-posta: geçerli adres küçük harfe çevrilir; adres dışı parça içeren değer reddedilir; boş geçer', () => {
    assert.equal(parse({ email: ' Ayse.O+x@Ornek.test ' }).data.email, 'ayse.o+x@ornek.test');
    for (const email of ['x?a=b@c.test', 'ayse@ornek', 'a b@c.test']) {
      const r = parse({ email });
      assert.equal(r.success, false, email);
      assert.equal(r.error.issues[0].message, 'Geçerli bir e-posta adresi yazın.');
    }
    assert.equal(parse({ email: '' }).data.email, undefined);
  });
  test('KL-03 e-posta bağlantısı adresi kodlar', () => {
    assert.equal(mailtoHref('ayse@ornek.test'), 'mailto:ayse@ornek.test');
    assert.equal(mailtoHref('x?a=b@c.test'), 'mailto:x%3Fa%3Db@c.test');
    const page = readFileSync(new URL('../../src/app/platform/(konsol)/talepler/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /href=\{mailtoHref\(r\.email\)\}/);
  });
});
