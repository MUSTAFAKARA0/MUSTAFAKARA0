#!/usr/bin/env bash
# tests/e2e → tests/e2e-https: testlerin içeriği aynı; yalnız "yerel sunucu" ön koşulu https'i de kabul eder ve http://${alan} → https://
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf e2e-https && cp -r e2e e2e-https
sed -i -E 's#\^http:\\/\\/\((localhost|127)#^https?:\\/\\/(\1#g; s#`http://\$\{#`https://${#g' e2e-https/*.spec.ts
diff -r e2e e2e-https | grep -c '^>' || true
