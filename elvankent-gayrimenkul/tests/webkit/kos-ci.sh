#!/usr/bin/env bash
# CI: önce WebKit (iki profil), sonra yalnız düşen testlerin dosyaları aynı düzende Chromium'la (ortam ↔ ürün ayrımı).
# WebKit'te düşen test varsa iş düşer.
set -uo pipefail
export WEBKIT_IKILI; WEBKIT_IKILI=$(node -p "require('@playwright/test').webkit.executablePath()")
echo "WebKit: $WEBKIT_IKILI"
node -e "require('@playwright/test').webkit.launch().then(async b=>{console.log('WebKit sürümü',b.version());await b.close()})"
s=0
PLAYWRIGHT_CHROMIUM_PATH="$PWD/tests/webkit/tarayici.sh" PW_JSON=pw-webkit.json npx playwright test -c pw.webkit.config.ts --project=safari-iphone --project=safari-masaustu ${WK_SECIM:-} || s=$?
mv test-results test-results-webkit
# Artifact'e erişilemeyen yerde inceleme için: düşen WebKit testlerinin sayfa özeti (yalnız sentetik demo verisi)
for f in test-results-webkit/*/error-context.md; do
  [ -f "$f" ] || continue
  echo "::group::SAYFA $(basename "$(dirname "$f")")"
  sed -n '/# Page snapshot/,/^# Test source/p' "$f" | head -c 9000
  echo; echo "::endgroup::"
done
node tests/webkit/dusenler.mjs pw-webkit.json > /tmp/dusen.txt
while read -r proje dosyalar; do
  [ -n "$dosyalar" ] || continue
  echo "::group::Chromium karşılaştırması ($proje)"
  # shellcheck disable=SC2086
  env -u PLAYWRIGHT_CHROMIUM_PATH PW_JSON="pw-$proje.json" npx playwright test -c pw.webkit.config.ts --project="$proje" $dosyalar || true
  echo "::endgroup::"
done < /tmp/dusen.txt
mkdir -p test-results; mv test-results test-results-chromium; mkdir test-results; mv test-results-webkit test-results-chromium test-results/
node tests/webkit/dusenler.mjs --tablo pw-webkit.json pw-chromium-masaustu.json pw-chromium-iphone.json
node tests/webkit/goruntu-gunluk.mjs test-results/test-results-webkit/wk-ekran || true
exit "$s"
