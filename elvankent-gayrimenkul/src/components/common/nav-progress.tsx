'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useTransition } from 'react';

type Navigate = (href: string, options: { replace?: boolean; scroll?: boolean }) => void;

const NavProgressContext = createContext<Navigate | null>(null);

/** Sağlayıcı yoksa null: bağlantı kendi geçişini yapar */
export const useNavProgress = () => useContext(NavProgressContext);

/**
 * Sayfa geçişinde üstte ince ilerleme çizgisi. Geçişi kabuk başlatır; telefonda menü tıklamayla kapansa da çizgi yeni
 * sayfa gelene dek kalır. Çizgi değişince içerik yeniden çizilmez (children sabittir).
 */
export function NavProgress({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const navigate = useCallback<Navigate>(
    (href, { replace, scroll }) => startTransition(() => (replace ? router.replace : router.push)(href, { scroll })),
    [router],
  );
  return (
    <NavProgressContext value={navigate}>
      {pending && <div role="progressbar" aria-label="Sayfa yükleniyor" className="pn-progress" />}
      {children}
    </NavProgressContext>
  );
}
