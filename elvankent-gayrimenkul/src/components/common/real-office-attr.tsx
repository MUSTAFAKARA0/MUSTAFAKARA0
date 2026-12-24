'use client';

import { useLayoutEffect } from 'react';
import { REAL_OFFICE_ATTR } from '@/platform/tenant/real-office-mark';

/** İşareti ekrandayken tutar: sayfa yenilenmeden geçişte ve ofis değiştirmede (betik çalışmaz) boyamadan önce ekler, çıkınca kaldırır */
export function RealOfficeAttr() {
  useLayoutEffect(() => {
    document.documentElement.setAttribute(REAL_OFFICE_ATTR, '');
    return () => document.documentElement.removeAttribute(REAL_OFFICE_ATTR);
  }, []);
  return null;
}
