import { expect, type Page } from '@playwright/test';

/**
 * `url` açılınca sayfanın KENDİ adresine gönderdiği sunucu eyleminin (POST) yanıt metni.
 * Gövde sayfanın içinde kopyalanır: tarayıcı, araç bağlantısındaki gövdeyi saklamayı bırakabildiği için
 * `response.text()` "No data found for resource" ile rastlantıyla düşüyordu. Yanıt gelmezse bekleme süresi dolar,
 * yanıt başarısızsa ya da sayfa bu sırada kendiliğinden yeniden yüklenirse test düşer.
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
  let belge = 0;
  const say = () => void belge++;
  page.on('domcontentloaded', say);
  await page.goto(url);
  const answer = await page.waitForFunction(() => (window as typeof window & { __eylemYaniti?: { metin: string } }).__eylemYaniti);
  const { metin } = (await answer.jsonValue())!;
  page.off('domcontentloaded', say);
  expect(belge, 'sayfa bir kez yüklendi').toBe(1);
  expect(metin, 'eylem başarılı yanıt verdi').toContain('"ok":true');
  return metin;
}

/**
 * Sayfanın KENDİ adresine gönderdiği bütün sunucu eylemlerinin yanıtları, gönderilme sırasıyla. `page.goto`dan önce çağrılır; dönen işlev,
 * o ana kadar gönderilenlerin hepsi bitince metinleri verir. Gövde yukarıdaki nedenle sayfanın içinde kopyalanır; okunamayan yanıt testi düşürür.
 */
export async function actionAnswers(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const w = window as typeof window & { __eylemYanitlari?: Promise<string>[] };
    const all = (w.__eylemYanitlari = [] as Promise<string>[]);
    const fetchFn = w.fetch.bind(w);
    w.fetch = (input, init) => {
      const answer = fetchFn(input, init);
      const to = new URL(input instanceof Request ? input.url : String(input), w.location.href);
      if (init?.method === 'POST' && to.pathname === w.location.pathname) {
        const text = answer.then((res) => res.clone().text());
        text.catch(() => {});
        all.push(text);
      }
      return answer;
    };
  });
  return () => page.evaluate(() => Promise.all((window as typeof window & { __eylemYanitlari?: Promise<string>[] }).__eylemYanitlari!));
}
