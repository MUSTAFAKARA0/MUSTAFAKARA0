#!/usr/bin/env bash
# tests/e2e → tests/e2e-https: testlerin içeriği aynı kalır. Değişenler: "yerel sunucu" ön koşulu https'i de kabul eder,
# http://${alan} → https://, '@playwright/test' → ../webkit/pw (WebKit araç farkları). İki dosyada telefon profili için uyarlama:
#  - karay-site: bir test düşünce kalanlar atlanmasın (serial → default)
#  - invitation: ofis adı telefonda kapalı menüde durur; 1024 px altında görünür yerine var olması aranır
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf e2e-https && cp -r e2e e2e-https
sed -i -E "s#\^http:\\\\/\\\\/\((localhost|127)#^https?:\\\\/\\\\/(\1#g; s#\`http://\\$\{#\`https://\${#g; s#from '@playwright/test'#from '../webkit/pw'#" e2e-https/*.spec.ts
sed -i "s/mode: 'serial'/mode: 'default'/" e2e-https/karay-site.spec.ts
sed -i -E "s#(getByText\(ORG\.name\)\.first\(\)\))\.toBeVisible\(#\1[(page.viewportSize()?.width ?? 1280) < 1024 ? 'toBeAttached' : 'toBeVisible'](#" e2e-https/invitation.spec.ts
grep -L "webkit/pw" e2e-https/*.spec.ts || true
diff -r e2e e2e-https | grep -c '^>' || true
