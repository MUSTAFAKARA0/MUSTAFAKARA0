import { DemoNotice } from '@/components/common/demo-notice';
import { RootNotFound, rootNotFoundMetadata } from '@/components/common/root-not-found';

export const metadata = rootNotFoundMetadata;

/** Kayıtlı olmayan adres: ofis bilinmez, demo ortamı şeridi görünür */
export default function TenantRootNotFound() {
  return (
    <>
      <DemoNotice />
      <RootNotFound />
    </>
  );
}
