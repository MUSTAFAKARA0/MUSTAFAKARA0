/**
 * Çıktıda kişisel veri arayan testler için ortak tarama.
 *
 * Kök neden: TGR-06 çıktının tamamında telefon parçası olarak '0555' arıyordu; `as_of` = 10:26:02.055572 anında ürün hatası olmadan
 * kırmızı oldu. Saat damgası mikrosaniye taşır, kısa rakam dizilerini rastlantıyla içerebilir.
 *
 * Çözüm: yalnız ADI VERİLEN tarih alanlarının değeri, tam bir ISO 8601 saat damgası olduğu DOĞRULANDIKTAN sonra taramanın dışında kalır.
 * Biçime uymayan değer (ör. tarih alanına yazılmış telefon) hata verir. Öteki bütün alanlar olduğu gibi taranır.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const ISO = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
export const isIsoTimestamp = (v) => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v));

/** Taranacak metin: `timeKeys` içindeki alanlar doğrulanıp '<zaman>' olur; null olduğu gibi kalır */
export function scanText(value, timeKeys) {
  const keys = new Set(timeKeys);
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => {
        if (!keys.has(k) || x === null) return [k, walk(x)];
        assert.ok(isIsoTimestamp(x), `${k} ISO saat damgası değil`);
        return [k, '<zaman>'];
      }),
    );
  };
  return JSON.stringify(walk(value));
}

/** Testin kendi ürettiği rastgele değer `part` içermesin: tarama daralmaz, yanlış alarm örnek veriden de gelmez */
export function drawWithout(make, collides) {
  for (let i = 0; i < 1000; i++) {
    const v = make();
    if (!collides(v)) return v;
  }
  throw new Error('çakışmayan örnek değer üretilemedi');
}
export const uuidWithout = (part) => drawWithout(randomUUID, (v) => v.includes(part));
