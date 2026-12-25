import type { Metadata } from 'next';
import { NotFoundView } from '@/components/common/error-view';
import { ROOT_NOT_FOUND_TEXT, rootNotFoundMetadata } from '@/components/common/root-not-found';

// 404 yanıtı ana sayfanın canonical'ını (karay/layout.tsx) miras almaz: bulunamayan adres bir sayfanın kopyası değildir
export const metadata: Metadata = { ...rootNotFoundMetadata, alternates: { canonical: null } };

/** Ana sayfa bağlantısı KARAYS sayfasına gider; burada ilan listesi olmadığından o düğme çizilmez */
export default function KarayNotFound() {
  return <NotFoundView {...ROOT_NOT_FOUND_TEXT} homeHref="/karay" listings={false} />;
}
