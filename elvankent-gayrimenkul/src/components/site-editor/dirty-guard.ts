'use client';

import { useEffect } from 'react';

/**
 * Kaydedilmemiş form değişikliği koruması (Site Kontrol Merkezi).
 * Kirli form sayısı modül düzeyinde tutulur: sekme bağlantıları ve yayın düğmesi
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

/** Bağlantı tıklamasında: kaydedilmemiş değişiklik varsa onay ister */
export function confirmLeave(e: { preventDefault: () => void }) {
  if (hasUnsavedChanges() && !window.confirm('Bu sekmede kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?')) e.preventDefault();
}
