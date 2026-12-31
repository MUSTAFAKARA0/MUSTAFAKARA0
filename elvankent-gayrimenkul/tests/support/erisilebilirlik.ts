import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** Masaüstü ve telefon genişliği */
export const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

/** Açılış hareketinde öğeler yarı saydamdır; ölçüm sonlu hareketler bitince yapılır (kaydırmaya bağlı hareket hiç bitmez, beklenmez) */
export const settled = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => null))));

/** İhlaller okunur özet olarak (boş dizi = ihlal yok). Hiçbir kural kapatılmaz; `kapsam` yalnız o bölgeyi tarar. */
export async function violations(page: Page, kapsam?: string) {
  const axe = new AxeBuilder({ page });
  if (kapsam) axe.include(kapsam);
  const { violations: found } = await axe.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return found.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.html.slice(0, 120)}`));
}
