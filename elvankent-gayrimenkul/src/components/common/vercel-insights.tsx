'use client';

import dynamic from 'next/dynamic';
import { useSyncExternalStore } from 'react';
import { hasAnalyticsConsent } from '@/components/common/cookie-consent';
import { isAccountLinkUrl } from '@/lib/account-link-url';

/** Ölçüm kütüphaneleri yalnızca onay verilince yüklenir: onaysız ziyaretçinin ilk betik paketine girmezler (mobil performans) */
const Analytics = dynamic(() => import('@vercel/analytics/next').then((m) => m.Analytics));
const SpeedInsights = dynamic(() => import('@vercel/speed-insights/next').then((m) => m.SpeedInsights));

const CONSENT_EVENT = 'eg:consent-change';

function subscribe(callback: () => void) {
  window.addEventListener(CONSENT_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CONSENT_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

/**
 * Vercel Speed Insights (Core Web Vitals: LCP, INP, CLS) ve Web Analytics.
 * Yalnızca Vercel'de çalışır (VERCEL=1). İkisi de çerez kullanmaz; yine de ikisi de
 * yalnızca ziyaretçi "Analitik" tercihini onayladıysa yüklenir (onaysız hiçbir ölçüm
 * betiği çalışmaz; çerez bildirimi ve çerez politikası bu davranışı anlatır — bkz.
 * common/cookie-consent.tsx, modules/content/default-pages.ts, docs/LEGAL_DATA_MAP.md).
 */
/**
 * Bileşen kaldırılsa da yüklenmiş betik sayfada kalır (SPA gezinmelerini dinlemeye devam eder);
 * onay geri çekilince her olay burada düşürülür. Tek onay okuyucu: hasAnalyticsConsent (12 ay süresi dahil).
 */
function gate<T>(event: T): T | null {
  if (!hasAnalyticsConsent()) return null;
  // Sunum sayfaları ölçülmez: eski biçimli bağlantıda erişim anahtarı adres yolundadır, ölçüm servisine gitmemelidir
  if (isPresentationUrl((event as { url?: unknown } | null)?.url)) return null;
  // Hesap bağlantısı sayfaları da ölçülmez: tek kullanımlık kod adrestedir
  if (isAccountLinkUrl((event as { url?: unknown } | null)?.url)) return null;
  return event;
}

export function isPresentationUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  let path = url;
  try {
    path = new URL(url, 'http://x').pathname;
  } catch {
    /* göreli ya da bozuk adres: olduğu gibi denetlenir */
  }
  return path === '/s' || path.startsWith('/s/') || path.startsWith('/koleksiyon/') || /\/t\/[^/]+\/(s|koleksiyon)(\/|$)/.test(path);
}

export function VercelInsights() {
  const consent = useSyncExternalStore(subscribe, hasAnalyticsConsent, () => false);
  if (!consent) return null;
  return (
    <>
      <SpeedInsights beforeSend={gate} />
      <Analytics beforeSend={gate} />
    </>
  );
}
