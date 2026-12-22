import type { Metadata } from 'next';
import { RootNotFound, rootNotFoundMetadata } from '@/components/common/root-not-found';

// 404 yanıtı ana sayfanın canonical'ını (karay/layout.tsx) miras almaz: bulunamayan adres bir sayfanın kopyası değildir
export const metadata: Metadata = { ...rootNotFoundMetadata, alternates: { canonical: null } };
export default RootNotFound;
