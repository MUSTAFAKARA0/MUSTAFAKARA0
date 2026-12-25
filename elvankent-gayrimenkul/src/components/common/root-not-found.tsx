import type { Metadata } from 'next';
import { NotFoundView } from '@/components/common/error-view';

export const rootNotFoundMetadata: Metadata = { title: 'Sayfa bulunamadı', robots: { index: false } };

export const ROOT_NOT_FOUND_TEXT = {
  title: 'Sayfa bulunamadı.',
  description: 'Adres hatalı yazılmış, sayfa taşınmış veya bu adreste yayında bir site bulunmuyor olabilir.',
};

/**
 * Yüzey kökü 404'ü (ofis paneli, KARAY platformu, KARAY sayfası, kayıtlı olmayan /
 * askıdaki alan adı). Kiracı sitelerindeki 404'ler markalı olarak
 * app/t/[tenant]/not-found.tsx ile gösterilir.
 *
 * Statik kalmalıdır: Next.js not-found bileşenlerini her sayfanın ağacında önceden
 * render eder; burada headers()/cookies() okumak ISR sayfalarını (ilan, bölge ve blog
 * detayı) çalışma anında dinamiğe çevirir ve 500 hatasına yol açar.
 *   listings=false  adresin sunulduğu alan adında ilan listesi olmayabilir (global-not-found.tsx: karays.com da buraya düşer)
 */
export function RootNotFound({ listings = true }: { listings?: boolean }) {
  return (
    <main className="flex min-h-dvh items-center">
      <NotFoundView {...ROOT_NOT_FOUND_TEXT} listings={listings} />
    </main>
  );
}
