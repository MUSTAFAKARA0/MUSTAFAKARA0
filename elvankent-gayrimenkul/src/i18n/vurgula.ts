import { createElement, Fragment, type ReactNode } from 'react';

/**
 * Çevrilmiş tam cümlenin içindeki tek değeri biçimli gösterir ("İlan no: **EKG-1**"): cümle parçalanmaz, değerin yeri dile göre
 * değişebilir. Kullanım: vurgula(t('ilanNo', { no }), no, <strong>{no}</strong>)
 */
export function vurgula(metin: string, deger: string | number, dugum: ReactNode): ReactNode {
  const at = metin.indexOf(String(deger));
  if (at < 0) return metin;
  return createElement(Fragment, null, metin.slice(0, at), dugum, metin.slice(at + String(deger).length));
}

/** Bir cümlede birden çok parça: sırayla verilir, metindeki yerleri dile göre değişebilir */
export function vurgulaCok(metin: string, parcalar: readonly (readonly [deger: string, dugum: ReactNode])[]): ReactNode {
  const [ilk, ...kalan] = parcalar.filter(([deger]) => deger && metin.includes(deger)).sort((a, b) => metin.indexOf(a[0]) - metin.indexOf(b[0]));
  if (!ilk) return metin;
  const at = metin.indexOf(ilk[0]);
  return createElement(Fragment, null, metin.slice(0, at), ilk[1], vurgulaCok(metin.slice(at + ilk[0].length), kalan));
}
