import { getT } from '#i18n';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { showsDemoNotice } from '@/lib/site-env';

/**
 * Demo / önizleme ortamı şeridi. Ziyaretçinin ve test edenin, sitedeki
 * ilanların ve kişilerin gerçek olmadığını her sayfada görmesini sağlar.
 * Production'da hiç render edilmez. Yalnız "gerçek ofis" diye işaretlenen ofiste kapanır (platform/tenant/real-office.ts):
 * sitede yazılmaz, panelde gizlenir. İşaret yoksa ya da okunamazsa görünür.
 */
export function DemoNotice() {
  if (!showsDemoNotice()) return null;
  return (
    <div role="note" className="demo-notice bg-warning-soft px-4 py-1.5 text-center text-[13px] leading-snug font-semibold text-warning">
      {getT(CERCEVE)('demo')}
    </div>
  );
}
