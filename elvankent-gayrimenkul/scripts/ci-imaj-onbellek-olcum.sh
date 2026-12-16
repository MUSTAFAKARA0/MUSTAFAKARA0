#!/usr/bin/env bash
# ÖLÇÜM (prototip): Supabase imajlarını önbellekten yüklemek, kayıt defterinden çekmeye göre ne kazandırır?
# Yalnız .github/workflows/elvankent-ci-olcum.yml tarafından çağrılır; hiçbir test çalıştırmaz, kapıları etkilemez.
#
# Tur 1 (önbellek yok): imajları çeker (süre A), docker save + zstd ile /tmp/supabase-imajlar'a yazar (süre B, boyut).
# Tur 2 (önbellek var): actions/cache geri yükler (süre adımın kendisinde), docker load (süre C), yığını başlatır (süre D).
# Kazanç = A − (geri yükleme + C). Sonuç adım özetine (GITHUB_STEP_SUMMARY) yazılır.
set -euo pipefail

DIR=/tmp/supabase-imajlar
EXCLUDE=studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor
WORK=$(mktemp -d)
cd "$WORK"
supabase init --force >/dev/null

now() { date +%s; }
summary() { echo "$*" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"; }

summary "### Supabase imaj önbelleği ölçümü — tur ${TUR:-?} (önbellek isabeti: ${CACHE_HIT:-false})"

if [ "${CACHE_HIT:-}" = "true" ] && [ -s "$DIR/imajlar.tar.zst" ]; then
  t=$(now)
  zstd -d -c "$DIR/imajlar.tar.zst" | docker load >/dev/null
  load_s=$(( $(now) - t ))
  before=$(docker images -q | sort -u)
  t=$(now)
  supabase start -x "$EXCLUDE" >/dev/null
  start_s=$(( $(now) - t ))
  # Başlatma sırasında yerelde olmayan imaj çekildiyse imaj listesi büyür
  pulled=$(comm -13 <(echo "$before") <(docker images -q | sort -u) | grep -c . || true)
  summary "- Önbellekten yükleme (zstd + docker load): **${load_s} sn**"
  summary "- Yığını başlatma (imajlar yerelde): **${start_s} sn**"
  summary "- Başlatma sırasında kayıt defterinden çekilen imaj: **${pulled}** (0 olmalı; değilse önbellek eksik)"
  summary "- Önbellek dosyası: $(du -h "$DIR/imajlar.tar.zst" | cut -f1)"
else
  t=$(now)
  supabase start -x "$EXCLUDE" >/dev/null
  pull_start_s=$(( $(now) - t ))
  images=$(docker ps --format '{{.Image}}' | sort -u)
  mkdir -p "$DIR"
  t=$(now)
  # shellcheck disable=SC2086
  docker save $images | zstd -T0 -3 -q -o "$DIR/imajlar.tar.zst"
  save_s=$(( $(now) - t ))
  summary "- Çekme + başlatma (önbelleksiz): **${pull_start_s} sn**"
  summary "- Kaydetme (docker save + zstd): **${save_s} sn**"
  summary "- İmaj sayısı: $(echo "$images" | wc -l)"
  summary "- Önbellek dosyası: $(du -h "$DIR/imajlar.tar.zst" | cut -f1)"
fi
supabase stop --no-backup >/dev/null 2>&1 || true
