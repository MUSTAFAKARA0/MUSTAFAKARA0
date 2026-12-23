'use client';

import { useLayoutEffect } from 'react';
import { ORG_PANEL_ATTR } from '@/lib/org-panel-scope';

/**
 * İşareti panel düzeni ekrandayken tutar: girişten panele sayfa yenilenmeden geçişte (betik çalışmaz) boyamadan önce ekler,
 * panelden çıkınca (giriş, kurulum) kaldırır.
 */
export function OrgPanelScope() {
  useLayoutEffect(() => {
    document.documentElement.setAttribute(ORG_PANEL_ATTR, '');
    return () => document.documentElement.removeAttribute(ORG_PANEL_ATTR);
  }, []);
  return null;
}
