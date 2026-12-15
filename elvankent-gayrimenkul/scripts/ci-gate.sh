#!/usr/bin/env bash
# Yayın kapısı (P0): zorunlu CI işlerinin sonucunu tek bir "ci-gate" denetiminde birleştirir.
# Branch ruleset'te YALNIZ bu iş zorunlu tutulur; gerçek işler (quality, database, database-legacy-schema) buradan denetlenir.
#
# Girdi (ortam): APP = changes işinin çıktısı ('true' uygulama değişti / 'false' değişmedi)
#                DRAFT = changes işinin çıktısı ('true' taslak PR)
#                R_CHANGES, R_QUALITY, R_DATABASE, R_LEGACY = needs.<iş>.result (success | failure | cancelled | skipped | boş)
# Kural:
#   - changes işi başarılı değilse ya da APP tanımsızsa: KIRMIZI (bilinmeyen durum hiçbir zaman geçer sayılmaz)
#   - DRAFT=true (taslak PR): her zaman KIRMIZI; ağır işler koşmadığı için birleştirilemez
#   - APP=true : üç işin hepsi 'success' olmalı; failure, cancelled, skipped (ör. ELVANKENT_CI_DB_TESTS kapalı) ya da boş = KIRMIZI
#   - APP=false: uygulama değişmedi; üç iş beklenen biçimde 'skipped' olmalı. Başka bir sonuç (ör. koşup düşmüş) = KIRMIZI
set -uo pipefail

fail() { echo "ci-gate: KIRMIZI — $*"; exit 1; }

[ "${R_CHANGES:-}" = "success" ] || fail "değişiklik algılama işi başarısız (${R_CHANGES:-boş})"

# Taslak PR: ağır işler bilerek koşmaz (CI tasarrufu). Kapı hiçbir zaman yeşil olmaz; "Ready for review" yapılınca tam CI koşar.
# DRAFT yalnız tam 'true' ise taslaktır; boş ya da başka değer taslak sayılmaz ve aşağıdaki olağan kurallar uygulanır.
if [ "${DRAFT:-}" = "true" ]; then
  fail "TASLAK PR — database ve database-legacy-schema çalıştırılmadı; PR 'Ready for review' yapılınca tam CI koşar"
fi

case "${APP:-}" in
  true)
    for pair in "quality:${R_QUALITY:-}" "database:${R_DATABASE:-}" "database-legacy-schema:${R_LEGACY:-}"; do
      job="${pair%%:*}"; res="${pair#*:}"
      [ "$res" = "success" ] || fail "$job sonucu '${res:-boş}' (zorunlu iş başarılı olmalı)"
    done
    echo "ci-gate: YEŞİL — quality, database, database-legacy-schema başarılı"
    ;;
  false)
    for pair in "quality:${R_QUALITY:-}" "database:${R_DATABASE:-}" "database-legacy-schema:${R_LEGACY:-}"; do
      job="${pair%%:*}"; res="${pair#*:}"
      [ "$res" = "skipped" ] || fail "uygulama değişmediği halde $job sonucu '${res:-boş}'"
    done
    echo "ci-gate: YEŞİL — uygulama dosyası değişmedi, ağır işler gerekmedi"
    ;;
  *)
    fail "APP değeri tanımsız ('${APP:-}')"
    ;;
esac
