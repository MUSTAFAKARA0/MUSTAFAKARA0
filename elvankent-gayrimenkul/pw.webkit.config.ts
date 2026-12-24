import { defineConfig, devices } from '@playwright/test';

/**
 * YALNIZ claude/karays-erken-tarayici deneme dalı (birleştirilmez). Playwright WebKit (gerçek Safari / iPhone DEĞİLDİR) ve aynı düzende Chromium
 * karşılaştırması. Uygulama ve yerel Supabase tests/webkit/tls-vekil.mjs üzerinden HTTPS'tir (Secure çerez).
 * Test dosyaları: tests/e2e-https (tests/webkit/kopyala.sh'nin ürettiği kopya) ve tests/webkit.
 */
process.loadEnvFile('.env.local');
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')) throw new Error('Yalnız yerel Supabase');

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
const chromium = { browserName: 'chromium' as const, channel: 'chromium', launchOptions: { executablePath } };
const webkit = { browserName: 'webkit' as const };
const firefox = { browserName: 'firefox' as const };

// Telefon genişliğinde de anlamlı olan mevcut dosyalar (geri kalanı masaüstü menüsüne dayanır)
const TELEFON = /tests[\\/]webkit[\\/]akislar\.spec\.ts|webkit[\\/](erken|odak|svg-logo)\.spec\.ts|e2e-https[\\/](visitor|acceptance|responsive|presentation-visitor|search-visitor|invitation|session|auth-screens|platform-konsol|karay-site)\.spec\.ts/;
// Masaüstü üst menüsünü / kullanıcı düğmesini arayan iki test telefonda anlamsız (karşılığı: WK-01, WK-13)
const MASAUSTU_MENUSU = /KARAY-01:|Hesap menüsünden çıkış yapılır/;
// Tarayıcıdan bağımsız ya da ikinci (KARAY_HOSTS'lu) sunucu / eski şema isteyen dosyalar
const DISARIDA = [/karay-dizinleme|customer-legacy|custom-domain|ekranlar/];

export default defineConfig({
  testDir: './tests',
  testMatch: /tests[\\/](e2e-https|webkit)[\\/][^\\/]*\.spec\.ts$/,
  testIgnore: DISARIDA,
  outputDir: './test-results',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: process.env.PW_JSON || 'pw-sonuc.json' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL,
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    ignoreHTTPSErrors: true,
    proxy: { server: process.env.VEKIL_ADRES || 'http://127.0.0.1:3445' },
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  // Telefon önce: acceptance.spec.ts dokunulmamış demo ilan sayısını bekler, masaüstü dosyaları ilan ekler
  projects: [
    { name: 'firefox-masaustu', use: { ...devices['Desktop Firefox'], ...firefox } },
    { name: 'safari-iphone', use: { ...devices['iPhone 13'], ...webkit }, testMatch: TELEFON, grepInvert: MASAUSTU_MENUSU },
    { name: 'safari-masaustu', use: { ...devices['Desktop Safari'], ...webkit }, testIgnore: [...DISARIDA, /acceptance/] },
    { name: 'chromium-iphone', use: { ...devices['iPhone 13'], ...chromium }, testMatch: TELEFON, grepInvert: MASAUSTU_MENUSU },
    { name: 'chromium-masaustu', use: { ...devices['Desktop Safari'], ...chromium }, testIgnore: [...DISARIDA, /acceptance/] },
  ],
});
