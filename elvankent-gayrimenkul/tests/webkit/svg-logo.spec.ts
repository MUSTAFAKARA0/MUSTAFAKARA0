import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from './pw';
import { dismissConsent } from '../support/tasarim';

/** YALNIZ deneme dalı: logo dönüştürme (src/lib/svg-logo.ts) WebKit ve Firefox'ta. 8 örnek + panelden gerçek yükleme */
const X = 'xmlns="http://www.w3.org/2000/svg"';
const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
type Beklenen = { en: number; boy: number; orta: number[]; kose: number[] } | { hata: RegExp };
const ORNEK: Record<string, [string, string, Beklenen]> = {
  duz: [`<svg ${X} viewBox="0 0 240 80"><rect width="240" height="80" fill="#00aa55"/></svg>`, 'logo', { en: 1200, boy: 400, orta: [0, 170, 85, 255], kose: [0, 170, 85, 255] }],
  olcusuz: [`<svg ${X} width="120" height="60"><circle cx="60" cy="30" r="25" fill="#ff0000"/></svg>`, 'logo_mobile', { en: 480, boy: 240, orta: [255, 0, 0, 255], kose: [0, 0, 0, 0] }],
  simge: [`<svg ${X} viewBox="0 0 40 20"><rect width="40" height="20" fill="#0000ff"/></svg>`, 'favicon', { en: 512, boy: 512, orta: [0, 0, 255, 255], kose: [0, 0, 0, 0] }],
  gradyan: [`<?xml version="1.0"?><svg ${X} viewBox="0 0 100 50"><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="100" height="50" fill="url(#g)"/></svg>`, 'logo', { en: 960, boy: 480, orta: [128, 128, 128, 255], kose: [0, 0, 0, 255] }],
  suzgec: [`<svg ${X} viewBox="0 0 100 50"><filter id="f"><feGaussianBlur stdDeviation="2"/></filter><rect x="20" y="10" width="60" height="30" filter="url(#f)"/></svg>`, 'logo', { en: 960, boy: 480, orta: [0, 0, 0, 255], kose: [0, 0, 0, 0] }],
  betik: [`<svg ${X}><script>1</script></svg>`, 'logo', { hata: /güvenlik nedeniyle kabul edilmedi/ }],
  bozuk: [`<svg ${X}><rect`, 'logo', { hata: /dönüştürülemedi/ }],
  paylasim: [`<svg ${X}/>`, 'og', { hata: /yalnızca logo ve site simgesi/ }],
};

test('LOGO-01 sekiz örnek çizim', async ({ page, browserName, browser }) => {
  console.log(`TARAYICI ${browserName} ${browser.version()}`);
  await page.goto('/');
  const js = ts.transpileModule(readFileSync(path.join(process.cwd(), 'src/lib/svg-logo.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  for (const [ad, [svg, kind, b]] of Object.entries(ORNEK)) {
    const r = (await page.evaluate(`(async () => { const L = (() => { const exports = {}; ${js}; return exports; })();
      try { const f = await L.toUploadableLogo(new File([${JSON.stringify(svg)}], 'logo.svg', { type: 'image/svg+xml' }), ${JSON.stringify(kind)});
        const u = new Uint8Array(await f.arrayBuffer()); let s = ''; for (const c of u) s += String.fromCharCode(c); return { tur: f.type, ad: f.name, png: btoa(s) }; }
      catch (e) { return { hata: e.message }; } })()`)) as { tur?: string; ad?: string; png?: string; hata?: string };
    if ('hata' in b) {
      expect(r.hata, ad).toMatch(b.hata);
      console.log(`LOGO ${browserName} ${ad} red`);
      continue;
    }
    expect(r.hata, ad).toBeUndefined();
    expect([r.tur, r.ad], ad).toEqual(['image/png', 'logo.png']);
    const { data, info } = await sharp(Buffer.from(r.png!, 'base64')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    const orta = px(info.width >> 1, info.height >> 1);
    const kose = px(0, 0);
    console.log(`LOGO ${browserName} ${ad} ${info.width}x${info.height} orta=${orta} kose=${kose}`);
    expect([info.width, info.height], ad).toEqual([b.en, b.boy]);
    for (const [k, got, want] of [['orta', orta, b.orta], ['köşe', kose, b.kose]] as const)
      got.forEach((v, i) => expect(Math.abs(v - want[i]), `${ad} ${k} ${got}`).toBeLessThanOrEqual(6));
  }
});

test('LOGO-02 panelden gerçek yükleme: üç alan', async ({ page, browserName }) => {
  await dismissConsent(page);
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(process.env.E2E_ADMIN_EMAIL!);
  await page.getByLabel('Şifre', { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
  await page.goto('/admin/site');
  const { data: me } = await service.from('organizations').select('id').eq('is_default', true).single();
  const oku = async (alan: string) => {
    const { data } = await service.from('site_configs').select('draft').eq('organization_id', me!.id).maybeSingle();
    const { data: ayar } = await service.from('organization_settings').select('logo_url, logo_mobile_url, favicon_url').eq('organization_id', me!.id).maybeSingle();
    return (data?.draft as { brand?: Record<string, string> } | undefined)?.brand?.[`${alan}_url`] ?? (ayar as Record<string, string | null> | null)?.[`${alan}_url`] ?? '';
  };
  for (const [alan, ornek] of [['logo', 'gradyan'], ['logo_mobile', 'olcusuz'], ['favicon', 'simge']] as const) {
    const eski = await oku(alan);
    await page.locator(`#branding-${alan}`).setInputFiles({ name: `${alan}.svg`, mimeType: 'image/svg+xml', buffer: Buffer.from(ORNEK[ornek][0]) });
    let yol = '';
    await expect
      .poll(async () => ((yol = await oku(alan)), yol !== '' && yol !== eski), { timeout: 30_000, message: `${alan} taslağa yazılmadı` })
      .toBe(true);
    expect(yol).toMatch(/\.png$/);
    console.log(`YUKLEME ${browserName} ${alan} ${yol.split('/').pop()}`);
  }
});
