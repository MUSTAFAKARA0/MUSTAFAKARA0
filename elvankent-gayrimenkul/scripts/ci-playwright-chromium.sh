#!/usr/bin/env bash
# CI: Playwright Chromium'u kurar ve AÇILDIĞINI doğrular.
#
# Neden: `npx playwright install --with-deps chromium` her koşuda `apt-get update` çalıştırır; koşucu imajında kayıtlı
# üçüncü taraf bir paket deposu 403 döndüğünde (16.12.2026, CI #445: packages.microsoft.com) proje hiçbir paketini oradan
# almadığı hâlde tarayıcı kurulumu, dolayısıyla bütün E2E adımı düşüyordu.
#
# Akış:
#   1. Tarayıcı ikilisi kurulur (önbellekte varsa indirilmez). apt KULLANILMAZ.
#   2. Tarayıcı gerçekten başlatılır ve boş bir sayfa açılır: sistem kitaplıkları koşucuda var mı, kanıtı budur.
#   3. Açılmazsa (koşucu imajı değişti, kitaplık eksik) eski yola dönülür: sistem bağımlılıkları apt ile kurulur
#      (bir kez yeniden denenir) ve tarayıcı yeniden sınanır.
# Güvence: tarayıcı sonunda açılmıyorsa betik sıfırdan farklı kodla çıkar; E2E adımı koşmaz, iş düşer (ci-gate KIRMIZI).
set -uo pipefail

probe() {
  node -e "
    const { chromium } = require('@playwright/test');
    const path = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
    (async () => {
      const b = await chromium.launch({ executablePath: path });
      const p = await b.newPage();
      await p.goto('about:blank');
      const v = b.version();
      await b.close();
      console.log('ci-playwright-chromium: tarayıcı açıldı — Chromium ' + v);
    })().catch((e) => { console.error('ci-playwright-chromium: tarayıcı AÇILMADI — ' + String(e && e.message || e).split('\n')[0]); process.exit(1); });
  "
}

echo "ci-playwright-chromium: tarayıcı ikilisi kuruluyor (apt yok)"
if ! npx playwright install chromium; then
  echo "ci-playwright-chromium: ilk kurulum başarısız; 15 sn sonra bir kez daha denenir" >&2
  sleep "${CI_PLAYWRIGHT_RETRY_SECONDS:-15}"
  npx playwright install chromium || { echo "::error title=Playwright::Chromium ikilisi indirilemedi" >&2; exit 1; }
fi

if probe; then
  echo "ci-playwright-chromium: sistem bağımlılıkları koşucuda MEVCUT (apt gerekmedi)"
  exit 0
fi

echo "::warning title=Playwright::Chromium açılmadı; sistem bağımlılıkları apt ile kuruluyor (yedek yol)"
if ! npx playwright install-deps chromium; then
  echo "ci-playwright-chromium: install-deps başarısız; ${CI_PLAYWRIGHT_RETRY_SECONDS:-15} sn sonra bir kez daha denenir" >&2
  sleep "${CI_PLAYWRIGHT_RETRY_SECONDS:-15}"
  npx playwright install-deps chromium || { echo "::error title=Playwright::Sistem bağımlılıkları kurulamadı" >&2; exit 1; }
fi
if probe; then
  echo "ci-playwright-chromium: yedek yoldan sonra tarayıcı açıldı"
  exit 0
fi
echo "::error title=Playwright::Chromium bağımlılıklar kurulduktan sonra da açılmadı" >&2
exit 1
