'use client';

import { useEffect, useState } from 'react';

/**
 * Kaydedilmemiş form değişikliği koruması (ofis paneli ve KARAYS konsolu ortak).
 * Kirli form sayısı modül düzeyinde tutulur: panel bağlantıları (intent-link.tsx) ve yayın düğmesi
 * bu sayıya bakarak kullanıcıyı uyarır; sayfa kapatılırken tarayıcı uyarısı çıkar.
 */
let dirtyForms = 0;

export function useDirtyGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    dirtyForms += 1;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      dirtyForms -= 1;
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [dirty]);
}

export function hasUnsavedChanges(): boolean {
  return dirtyForms > 0;
}

/**
 * Formun başlangıç değeri: kaydedilen değer, sayfa tazelenmesini beklemeden başlangıç sayılır; kayıttan sonra yazılan yine kirlidir.
 * Tazeleme bitip sunucudan yeni değer (yeni nesne) gelince o geçerli olur.
 */
export function useSavedValue<T extends object | null>(server: T): [T, (saved: T) => void] {
  const [own, setOwn] = useState<{ server: T; saved: T } | null>(null);
  // Eski kayıt bırakılır: sunucu değeri sonra yine aynı (ör. null) olursa geri alınan taslak kayıtlı sayılmasın
  if (own && own.server !== server) setOwn(null);
  return [own && own.server === server ? own.saved : server, (saved) => setOwn({ server, saved })];
}

/**
 * Kaydetme sonrası sayfa tazelemesi (router.refresh) sürerken formun "kirli" durumu eskidir: form, kaydedilen değeri yeni
 * başlangıç değeri olarak ancak tazeleme bitince alır. Yayın düğmesi bu sürede yanlış "kaydedilmemiş değişiklik" uyarısı
 * vermesin diye tazelemenin bitmesi beklenir (PO-7 kök nedeni: uyarı onayı reddedilince yayın penceresi açılmıyordu).
 */
let refreshing = 0;
export function beginSaveRefresh(): () => void {
  refreshing += 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    refreshing = Math.max(0, refreshing - 1);
  };
}
export async function waitForSaveRefresh(timeoutMs = 5000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (refreshing > 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  // Tazeleme bitti: kirli sayısının yeni başlangıç değerleriyle güncellenmesi için bir kare daha
  await new Promise((r) => requestAnimationFrame(() => r(null)));
}

/** Panel içi geçişten önce: kaydedilmemiş değişiklik varsa onay ister. Aynı sayfanın bağlantısı (çapa) formu kapatmaz, sorulmaz */
export function confirmLeave(href?: string): boolean {
  if (!hasUnsavedChanges()) return true;
  if (href) {
    const to = new URL(href, window.location.href);
    if (to.pathname === window.location.pathname && to.search === window.location.search) return true;
  }
  return window.confirm('Bu sekmede kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?');
}

/**
 * Otomatik kaydeden ekranların bekleyen kaydı. `send`: her şey kaydedildiyse true döner.
 * `discard`: kullanıcı kaydetmeden çıkmayı onayladı; ekran kapanırken yeniden göndermez, hata iletisi göstermez.
 */
const pendingSaves = new Map<() => Promise<boolean>, (() => void) | undefined>();
export function addPendingSave(send: () => Promise<boolean>, discard?: () => void): () => void {
  pendingSaves.set(send, discard);
  return () => void pendingSaves.delete(send);
}

/** Oturum kapanmadan ya da ofis değişmeden önce: bekleyen kayıtlar gönderilir; kaydedilemeyen kalırsa onay istenir */
export async function confirmSessionLeave(): Promise<boolean> {
  const saved = await Promise.all([...pendingSaves.keys()].map((send) => send().catch(() => false)));
  if (saved.every(Boolean)) return confirmLeave();
  if (!window.confirm('Kaydedilemeyen değişiklikler var. Kaydetmeden çıkılsın mı?')) return false;
  pendingSaves.forEach((discard) => discard?.());
  return true;
}
