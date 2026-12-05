'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { buttonVariants, type ButtonVariantProps } from '@/components/ui/button-variants';

/** Radix Dialog yalnızca pencere ilk açıldığında yüklenir (ilk betik paketi küçük kalır) */
const Switch = dynamic(() => import('@/components/ui/form-controls').then((m) => m.Switch));
const CookieDialogShell = dynamic(() => import('@/components/common/cookie-dialog-shell'));

/** ui/button.tsx ile aynı görünüm; Radix Slot ve lucide ikonları ilk betik paketine girmesin diye yalnızca sınıf üreticisini kullanır */
function Button({ variant, size, className, type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & ButtonVariantProps) {
  return <button type={type} className={buttonVariants({ variant, size, className })} {...props} />;
}

/* ---------------------------------------------------------------------------
 * Çerez tercihleri (kiracı siteleri ve KARAYS sayfası ortak kullanır; bu yüzden
 * ortak katmandadır — kiracı sitesi bileşeni değildir)
 * Zorunlu: yönetici oturum çerezleri (ziyaretçide oluşmaz) ve tarayıcı
 * depolaması (favoriler/karşılaştırma, çerez tercihi). Analitik: Vercel Web
 * Analytics ve Speed Insights yalnızca onay verilirse yüklenir
 * (common/vercel-insights.tsx). Pazarlama çerezi kullanılmaz; ileride eklenecek
 * hizmetler de hasAnalyticsConsent() ile koşullanır.
 * ------------------------------------------------------------------------- */
const CONSENT_KEY = 'eg:consent';
const CONSENT_EVENT = 'eg:consent-change';
const OPEN_EVENT = 'eg:consent-open';

interface Consent {
  v: 1;
  analytics: boolean;
  at: string;
}

let cachedRaw: string | null | undefined;
/** Depolama kapalıysa her çağrıda AYNI nesne döner (useSyncExternalStore anlık görüntüsü sabit kalmalı) */
const STORAGE_BLOCKED: Consent = { v: 1, analytics: false, at: '' };
let cachedConsent: Consent | null = null;

function readConsent(): Consent | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(CONSENT_KEY);
  } catch {
    return STORAGE_BLOCKED;
  }
  if (raw === cachedRaw) return cachedConsent;
  cachedRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as Consent) : null;
    // 12 ay sonra tercih yeniden sorulur
    cachedConsent =
      parsed && parsed.v === 1 && Date.now() - new Date(parsed.at).getTime() < 365 * 86_400_000 ? parsed : null;
  } catch {
    cachedConsent = null;
  }
  return cachedConsent;
}

function saveConsent(analytics: boolean) {
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ v: 1, analytics, at: new Date().toISOString() }));
  } catch {
    // depolama kapalıysa bu sayfa için geçerli
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

function subscribeConsent(cb: () => void) {
  window.addEventListener(CONSENT_EVENT, cb);
  return () => window.removeEventListener(CONSENT_EVENT, cb);
}

/** İleride eklenecek analitik hizmetleri için tek kontrol noktası */
export function hasAnalyticsConsent(): boolean {
  return typeof window !== 'undefined' && readConsent()?.analytics === true;
}

const SERVER_PLACEHOLDER: Consent = { v: 1, analytics: false, at: 'server' };

export function CookiePreferencesLink({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Çerez tercihleri
    </button>
  );
}

/**
 * Çerez bildirimi + tercih penceresi.
 *   policyHref  "Çerez politikası" bağlantısı (kiracı sitesi: /cerez-politikasi; KARAYS: /karay/yasal/cerez-politikasi)
 */
export function CookieConsent({ raised, policyHref = '/cerez-politikasi' }: { raised?: boolean; policyHref?: string }) {
  const consent = useSyncExternalStore(subscribeConsent, readConsent, () => SERVER_PLACEHOLDER);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  const openPreferences = () => {
    setAnalytics(readConsent()?.analytics ?? false);
    setDialogOpen(true);
  };

  // Alt bilgideki "Çerez tercihleri" bağlantısı pencereyi açar
  useEffect(() => {
    const onOpen = () => {
      setAnalytics(readConsent()?.analytics ?? false);
      setDialogOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  return (
    <>
      {consent === null && !dialogOpen && (
        <div
          role="region"
          aria-label="Çerez bildirimi"
          className={`fixed inset-x-0 z-30 animate-fade-up border-t border-border bg-surface shadow-[0_-4px_16px_rgba(0,0,0,0.08)] ${raised ? 'bottom-24 lg:bottom-0' : 'bottom-0'}`}
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
            <p className="text-[12.5px] leading-snug text-foreground/85 sm:text-[13px]">
              Yalnızca zorunlu çerezler kullanılır; anonim ölçüm (Vercel Web Analytics, Speed&nbsp;Insights) yalnızca izninizle çalışır.{' '}
              <Link href={policyHref} className="whitespace-nowrap font-semibold text-primary-ink underline underline-offset-2">
                Çerez politikası
              </Link>
            </p>
            <div className="flex shrink-0 items-center gap-2">
              {/* KVKK Çerez Rehberi (2025): reddetmek kabul etmek kadar kolay ve görünür olmalı → iki düğme aynı görünüm ve büyüklükte */}
              <Button size="sm" variant="outline" onClick={() => saveConsent(true)}>
                Kabul et
              </Button>
              <Button size="sm" variant="outline" onClick={() => saveConsent(false)}>
                Reddet
              </Button>
              <Button size="sm" variant="ghost" onClick={openPreferences}>
                Tercihler
              </Button>
            </div>
          </div>
        </div>
      )}
      {dialogOpen && (
        <CookieDialogShell open={dialogOpen} onOpenChange={setDialogOpen}>
          <div className="mt-5 space-y-5">
            <Switch
              checked
              disabled
              onCheckedChange={() => undefined}
              label="Zorunlu"
              description="Sitenin çalışması ve güvenliği için gereklidir (ör. çerez tercihinizin ve favorilerinizin tarayıcıda tutulması, yönetici oturumu). Kapatılamaz."
            />
            <Switch
              checked={analytics}
              onCheckedChange={setAnalytics}
              label="Analitik"
              description="Vercel Web Analytics (anonim sayfa ziyareti istatistikleri) ve Vercel Speed Insights (sayfa hızı ölçümü). Çerez kullanmaz; ziyaretler kimliğinizle eşleştirilmeden toplu sayılır. Sağlayıcı Vercel Inc. (ABD). Yalnızca izin verirseniz yüklenir; izninizi buradan dilediğiniz zaman geri alabilirsiniz."
            />
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Vazgeç
            </Button>
            <Button
              onClick={() => {
                saveConsent(analytics);
                setDialogOpen(false);
              }}
            >
              Tercihleri kaydet
            </Button>
          </div>
        </CookieDialogShell>
      )}
    </>
  );
}
