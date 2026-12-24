#!/usr/bin/env bash
# YALNIZ deneme dalı: yavaş açılış testleri WebKit (masaüstü, iPhone 13 profili) ve Firefox'ta
set -uo pipefail
s=0
for p in safari-masaustu safari-iphone firefox-masaustu; do
  PW_JSON="pw-$p.json" npx playwright test -c pw.webkit.config.ts --project="$p" --output="test-results/$p" tests/webkit/erken || s=1
done
exit "$s"
