#!/usr/bin/env bash
# CI: yerel Supabase yığınını sınırlı sayıda, artan beklemeyle başlatır.
#
# Neden: `supabase start` imajları public.ecr.aws'tan kimliksiz çeker; aynı anda üç iş çekince kayıt defteri
# "toomanyrequests: Rate exceeded" döndürüp işi testler başlamadan düşürebiliyor (15–16.12.2026: koşu 49721928176,
# CI #443 ve #445 günlükleri). CLI'ın kendi kısa yeniden denemesi (4 sn) bu sınırı aşmaya yetmiyor.
#
# Güvence: deneme sayısı SINIRLIDIR; son deneme de başarısızsa betik sıfırdan farklı kodla çıkar ve iş düşer
# (ci-gate KIRMIZI). Hiçbir hata yutulmaz, hiçbir test atlanmaz.
#
# Kullanım: bash scripts/ci-supabase-start.sh [supabase start'a geçecek argümanlar]
# Ortam:    CI_SUPABASE_ATTEMPTS (varsayılan 3), CI_SUPABASE_BACKOFF_SECONDS (ilk bekleme, varsayılan 20; her denemede 3 katı)
set -uo pipefail

attempts="${CI_SUPABASE_ATTEMPTS:-3}"
wait_s="${CI_SUPABASE_BACKOFF_SECONDS:-20}"
case "$attempts" in ''|*[!0-9]*|0) echo "ci-supabase-start: CI_SUPABASE_ATTEMPTS geçersiz ($attempts)" >&2; exit 2 ;; esac
case "$wait_s" in ''|*[!0-9]*) echo "ci-supabase-start: CI_SUPABASE_BACKOFF_SECONDS geçersiz ($wait_s)" >&2; exit 2 ;; esac

n=1
while :; do
  started=$(date +%s)
  echo "ci-supabase-start: deneme $n/$attempts"
  supabase start "$@"
  code=$?
  if [ "$code" -eq 0 ]; then
    echo "ci-supabase-start: BAŞARILI — deneme $n/$attempts, $(( $(date +%s) - started )) sn"
    exit 0
  fi
  echo "ci-supabase-start: deneme $n/$attempts başarısız (çıkış $code, $(( $(date +%s) - started )) sn)" >&2
  if [ "$n" -ge "$attempts" ]; then
    echo "::error title=Yerel Supabase başlatılamadı::$attempts denemenin hepsi başarısız (son çıkış $code)" >&2
    exit 1
  fi
  # Yarım kalan kapsayıcılar bir sonraki denemeyi "address already in use" ile düşürmesin; veri yok, yedek alınmaz
  supabase stop --no-backup >/dev/null 2>&1 || true
  echo "ci-supabase-start: $wait_s sn bekleniyor"
  sleep "$wait_s"
  wait_s=$(( wait_s * 3 ))
  n=$(( n + 1 ))
done
