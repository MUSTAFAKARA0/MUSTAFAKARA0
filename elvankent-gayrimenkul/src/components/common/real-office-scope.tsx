import { RealOfficeAttr } from '@/components/common/real-office-attr';
import { isRealOffice } from '@/platform/tenant/real-office';
import { REAL_OFFICE_SCRIPT } from '@/platform/tenant/real-office-mark';

/** Panel sayfaları: "gerçek ofis" diye işaretlenen ofiste kök düzendeki demo şeridini gizler. Öteki ofislerde hiçbir şey yazmaz */
export async function RealOfficeScope({ orgId }: { orgId: string | undefined }) {
  if (!orgId || !(await isRealOffice(orgId))) return null;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: REAL_OFFICE_SCRIPT }} />
      <RealOfficeAttr />
    </>
  );
}
