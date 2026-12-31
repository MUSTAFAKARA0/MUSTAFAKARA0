'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
import { confirmLeave } from '@/components/common/dirty-guard';
import { useNavProgress } from '@/components/common/nav-progress';

/**
 * Panel bağlantısı: sayfa açılır açılmaz ön yükleme YAPMAZ, kullanıcı niyet gösterince
 * (fare üzerine gelme, klavye odağı, dokunma) ön yükler.
 *
 * Neden: yönetim sayfaları kişiye özeldir (dinamik); varsayılan ön yükleme, menüdeki her
 * bağlantı için sunucuda düzeni (oturum + ofis sorguları) ayrı ayrı çalıştırıyordu.
 * Ölçüm: tek panel sayfası açılışı 136–206 Supabase isteği üretiyordu (12 bağlantı × 2).
 *
 * Kaydedilmemiş form varken geçiş onay ister (dirty-guard.ts); yeni sekme ve indirmede onNavigate çalışmaz, sorulmaz.
 * Ofis panelinde geçiş ilerleme çizgisiyle yapılır (nav-progress.tsx).
 */
export default function IntentLink({ prefetch, href, onMouseEnter, onTouchStart, onFocus, onNavigate, ...props }: ComponentProps<typeof NextLink>) {
  const router = useRouter();
  const navigate = useNavProgress();
  const warm = () => {
    if (typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')) router.prefetch(href);
  };
  return (
    <NextLink
      href={href}
      prefetch={prefetch ?? false}
      onMouseEnter={(e) => {
        warm();
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        warm();
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        warm();
        onFocus?.(e);
      }}
      onNavigate={(e) => {
        let stopped = false;
        onNavigate?.({ preventDefault: () => (stopped = true) });
        if (stopped || !confirmLeave(typeof href === 'string' ? href : undefined)) return e.preventDefault();
        if (!navigate || typeof href !== 'string') return;
        e.preventDefault();
        navigate(href, { replace: props.replace, scroll: props.scroll });
      }}
      {...props}
    />
  );
}
