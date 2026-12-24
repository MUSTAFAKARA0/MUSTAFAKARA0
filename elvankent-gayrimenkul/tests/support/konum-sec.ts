import { expect, type Locator } from '@playwright/test';

/**
 * Yazarak seçim kutusu (components/ui/search-select.tsx) için ortak adımlar: yerel <select>'in selectOption'ının karşılığı.
 * `alan`: kutunun yazı alanı (getByRole('combobox') ya da getByLabel ile bulunur).
 */
const kacis = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Elvankent" · "Elvankent (semt)" · "Yusuf (köy)": tür eki yalnız yeni şemada görünür */
const etiket = (ad: string) => new RegExp(`^${kacis(ad)}( \\((semt|köy)\\))?$`);
const kutu = (alan: Locator) => alan.page().locator('[data-radix-popper-content-wrapper]').filter({ has: alan.page().locator('[role="listbox"]') });

/** Adı yazar, listede tam o adı taşıyan satırı seçer */
export async function konumSec(alan: Locator, ad: string): Promise<void> {
  await expect(alan).toBeEnabled();
  const satir = kutu(alan).locator('[role="option"]').filter({ hasText: etiket(ad) });
  // Sayfa etkinleşmeden yazılan ya da ilçe listesi yüklenirken yazılan ad için yeniden denenir
  await expect(async () => {
    await alan.fill('');
    await alan.fill(ad);
    await expect(satir).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await satir.click();
  await expect(alan).toHaveValue(etiket(ad));
}

/** Listedeki kayıt sayısı ve görünen adlar (tür eki atılmış; en çok 50 satır çizilir, sayı bütün listenindir) */
export async function konumListesi(alan: Locator): Promise<{ toplam: number; adlar: string[] }> {
  await expect(alan).toBeEnabled();
  const liste = kutu(alan);
  await expect(async () => {
    // Yazı alanının başına basılır (sağda temizleme düğmesi olabilir)
    if (!(await liste.isVisible())) await alan.click({ position: { x: 12, y: 12 } });
    await expect(liste).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const adlar = (await liste.locator('[role="option"]').allInnerTexts()).map((x) => x.trim().replace(/ \((semt|köy)\)$/, ''));
  const not = liste.getByText(/^\d+ kayıttan ilk \d+ tanesi/);
  const toplam = (await not.count()) ? Number(/^\d+/.exec(await not.innerText())![0]) : adlar.length;
  await alan.press('Escape');
  await expect(liste).toHaveCount(0);
  return { toplam, adlar };
}
