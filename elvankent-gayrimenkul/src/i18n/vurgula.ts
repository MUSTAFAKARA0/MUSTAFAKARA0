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
