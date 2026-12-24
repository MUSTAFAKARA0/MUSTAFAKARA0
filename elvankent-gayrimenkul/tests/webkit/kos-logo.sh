#!/usr/bin/env bash
# YALNIZ deneme dalı: logo dönüştürme + panelden yükleme + site oluşturucu logo testi; WebKit (masaüstü, iPhone profili) ve Firefox
set -uo pipefail
s=0
yol() { node -p "require('@playwright/test').$1.executablePath()"; }
kos() { # tarayıcı, proje, geri kalan playwright değişkenleri
  local t=$1 p=$2; shift 2
  WEBKIT_IKILI=$(yol "$t") PLAYWRIGHT_CHROMIUM_PATH="$PWD/tests/webkit/tarayici.sh" PW_JSON="pw-$p.json" npx playwright test -c pw.webkit.config.ts --project="$p" --output="test-results/$p" "$@" || s=1
}
kos webkit safari-masaustu tests/webkit/svg-logo
kos webkit safari-iphone tests/webkit/svg-logo
kos firefox firefox-masaustu tests/webkit/svg-logo
kos webkit safari-masaustu e2e-https/site-builder -g TEST-SITE-06
kos firefox firefox-masaustu e2e-https/site-builder -g TEST-SITE-06
exit "$s"
