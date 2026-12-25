import type { Page } from '@playwright/test';

/**
 * `url` açılınca sayfanın KENDİ adresine gönderdiği sunucu eyleminin (POST) yanıt metni.
 * Gövde sayfanın içinde kopyalanır: tarayıcı, araç bağlantısındaki gövdeyi saklamayı bırakabildiği için
 * `response.text()` "No data found for resource" ile rastlantıyla düşüyordu. Yanıt gelmezse bekleme süresi dolar ve test düşer.
 */
export async function actionAnswer(page: Page, url: string): Promise<string> {
  await page.addInitScript(() => {
    const w = window as typeof window & { __eylemYaniti?: { metin: string } };
    const fetchFn = w.fetch.bind(w);
    w.fetch = async (input, init) => {
      const res = await fetchFn(input, init);
      const to = new URL(input instanceof Request ? input.url : String(input), w.location.href);
      if (init?.method === 'POST' && to.pathname === w.location.pathname) {
        const copy = res.clone();
        void copy.text().then((metin) => (w.__eylemYaniti = { metin }));
      }
      return res;
    };
  });
  await page.goto(url);
  const answer = await page.waitForFunction(() => (window as typeof window & { __eylemYaniti?: { metin: string } }).__eylemYaniti);
  return (await answer.jsonValue())!.metin;
}
