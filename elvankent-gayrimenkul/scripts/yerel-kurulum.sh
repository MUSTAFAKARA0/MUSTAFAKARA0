#!/usr/bin/env bash
# =============================================================================
# Tek komutla yerel deneme ortamı: boş veritabanı + demo verisi + yönetici + taze derleme + iki sunucu + son kontrol.
#
#   npm run yerel:kur                        hepsini kurar, sonunda "TAMAM" yazar
#   npm run yerel:kur -- --yalniz-veritabani derleme ve sunucu yok
#   npm run yerel:durdur                     sunucuları ve yerel veritabanını (verisiyle) kaldırır; veritabanı
#                                            kapatılamazsa hata verir (kurarken verdiğiniz SUPABASE_BIN burada da gerekir)
#
# Dolu bir yerel veritabanında durur; önce "npm run yerel:durdur". Uzak hiçbir adrese bağlanmaz: .env.local uzak bir
# projeyi gösteriyorsa hiçbir şey yapmadan durur. Gerekenler: Docker, Node.js 22, psql, Supabase CLI 2.121.0.
# İkinci sunucu (3001) KARAYS alan adıyla AYRI derlenir; dizinleme testi bunu ister (SETUP.md › Uçtan uca test hazırlığı).
#
# SUPABASE_BIN: supabase komutu (varsayılan: supabase)
# YEREL_PORT_ON: yerel yığının port başı (varsayılan 543 → 54321, 54322…); aynı bilgisayarda ikinci yığın için değiştirin
# YEREL_SUNUCU: ilk sunucunun portu (varsayılan 3000; ikincisi bir fazlası)
# İkinci sunucunun kopyası ve günlükler proje klasörünün yanında değil, geçici klasörde durur: ${TMPDIR:-/tmp}/karays-yerel
# =============================================================================
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

SB=${SUPABASE_BIN:-supabase}
ON=${YEREL_PORT_ON:-543}
P1=${YEREL_SUNUCU:-3000}
P2=$((P1 + 1))
DIR=${TMPDIR:-/tmp}/karays-yerel
KARAY_AD=karay.example.test
dur() { echo "✗ $*" >&2; exit 1; }
acik() { (exec 3<> "/dev/tcp/127.0.0.1/$1") 2> /dev/null; }

EYLEM=${1:-kur}
SUNUCULAR=1
case "$EYLEM" in
  kur | --yalniz-veritabani) [ "$EYLEM" = kur ] || SUNUCULAR=0 ;;
  durdur)
    for p in "$DIR/sunucu1.pid" "$DIR/sunucu2.pid"; do
      [ -f "$p" ] || continue
      # Sunucu kendi süreç grubunda başlatıldı: next'in alt süreci de kapanır
      kill -- "-$(cat "$p")" 2> /dev/null || true
    done
    rm -rf "$DIR"
    if [ -f supabase/config.toml ]; then
      command -v "$SB" > /dev/null || dur "Supabase CLI bulunamadı; yerel veritabanı kapatılmadı. Kurarken verdiğiniz SUPABASE_BIN ile yeniden çalıştırın."
      "$SB" stop --no-backup > /dev/null || dur "Supabase CLI hata verdi; yerel veritabanı kapatılmadı."
    fi
    echo "Yerel ortam kaldırıldı (.env.local ve supabase/config.toml yerinde)"
    exit 0 ;;
  *) dur "Bilinmeyen eylem: $EYLEM (kur | --yalniz-veritabani | durdur)" ;;
esac
[[ "$ON" =~ ^[0-9]{3}$ ]] || dur "YEREL_PORT_ON üç haneli olmalı"

# --- 1. Ön koşullar: eksik varsa hiçbir şey başlatılmaz
docker info > /dev/null 2>&1 || dur "Docker çalışmıyor"
command -v psql > /dev/null || dur "psql yok (PostgreSQL istemcisi)"
command -v "$SB" > /dev/null || dur "Supabase CLI yok: ayrı bir klasörde 'npm i supabase@2.121.0', sonra SUPABASE_BIN=…/node_modules/.bin/supabase"
SURUM=$("$SB" --version 2> /dev/null | tail -1)
[ "$SURUM" = 2.121.0 ] || echo "! Supabase CLI $SURUM; depo 2.121.0 ile denendi"
API=http://127.0.0.1:${ON}21
DB_URL=postgresql://postgres:postgres@127.0.0.1:${ON}22/postgres
if [ -f .env.local ]; then
  eski=$(sed -nE "s/^NEXT_PUBLIC_SUPABASE_URL=['\"]?([^'\"]*)['\"]?\$/\1/p" .env.local | tail -1)
  [ "$eski" = "$API" ] || dur ".env.local bu yerel yığını ($API) göstermiyor. Dosyayı kenara alın, sonra yeniden çalıştırın; hiçbir şey değiştirilmedi."
fi
if [ $SUNUCULAR = 1 ]; then
  for p in "$P1" "$P2"; do ! acik "$p" || dur "$p portu dolu. Önce o sunucuyu kapatın (npm run yerel:durdur)"; done
fi

# --- 2. Boş yerel veritabanı
echo "== yerel Supabase"
[ -f supabase/config.toml ] || "$SB" init > /dev/null
ayar() { sed -E "$1" supabase/config.toml > supabase/config.toml.yeni && mv supabase/config.toml.yeni supabase/config.toml; }
# Ayrı proje adı: bilgisayardaki başka bir Supabase yığınına (ve verisine) dokunulmaz
ayar "s/^project_id = .*/project_id = \"karays-yerel-${ON}\"/
s/^(port|shadow_port) = [0-9]{3}([0-9]{2})\$/\1 = ${ON}\2/
/^\[auth.mfa.totp\]/,/^\$/ s/^(enroll_enabled|verify_enabled) = false/\1 = true/
/^\[db.seed\]/,/^\$/ s/^enabled = true/enabled = false/"
grep -qE "^port = ${ON}22\$" supabase/config.toml || dur "supabase/config.toml: veritabanı portu ${ON}22 yapılamadı"
gecis() { ayar "/^\[db.migrations\]/,/^\$/ s/^enabled = (true|false)/enabled = $1/"; }
# Temel dosyaları "start" değil bos-kurulum.sh uygular: böylece dolu veritabanı denetimi hep çalışır
gecis false
trap 'gecis true' EXIT
"$SB" start -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor > /dev/null
gecis true
SUPABASE_BIN="$SB" DB_URL="$DB_URL" bash scripts/bos-kurulum.sh || dur "Veritabanı kurulmadı. Dolu ya da yarım bir yerel veritabanını silmek için: npm run yerel:durdur"

# --- 3. .env.local (yalnız yoksa yazılır; değerler ekrana basılmaz)
[ -d node_modules ] || npm ci
if [ ! -f .env.local ]; then
  set -a; . <("$SB" status -o env 2> /dev/null); set +a
  gizli() { openssl rand -hex 32; }
  yaz() { printf "%s='%s'\n" "$1" "$2"; }
  (umask 077; {
    yaz NEXT_PUBLIC_SUPABASE_URL "$API"
    yaz NEXT_PUBLIC_SUPABASE_ANON_KEY "${PUBLISHABLE_KEY:?supabase status PUBLISHABLE_KEY vermedi}"
    yaz SUPABASE_SERVICE_ROLE_KEY "${SECRET_KEY:?supabase status SECRET_KEY vermedi}"
    yaz DB_URL "$DB_URL"
    yaz NEXT_PUBLIC_SITE_URL "http://localhost:$P1"
    yaz IP_HASH_SALT "$(gizli)"
    yaz SUNUM_ZIYARETCI_ANAHTARI "$(gizli)"
    yaz CRON_SECRET "$(gizli)"
    yaz NEXT_IMAGE_ALLOW_LOCAL_IP 1
    # Gerçek e-posta ve DNS yok: testler sahte sunucuları (4010, 4011) kendisi açar
    yaz SITE_ENV demo
    yaz EMAIL_PROVIDER resend
    yaz RESEND_API_KEY ci-test-key
    yaz RESEND_API_BASE http://127.0.0.1:4010
    yaz EMAIL_FROM 'KARAY CI <davet@example.test>'
    yaz DOMAIN_DNS_RESOLVER_URL http://127.0.0.1:4011/dns-query
    yaz DOMAIN_TARGET_CNAME sites.karay.test
    yaz DOMAIN_TARGET_A 203.0.113.10
    yaz E2E_ADMIN_EMAIL e2e-admin@example.test
    yaz E2E_ADMIN_PASSWORD "Yerel-$(openssl rand -hex 8)"
    yaz E2E_BASE_URL "http://localhost:$P1"
    yaz E2E_KARAY_BASE_URL "http://localhost:$P2"
  } > .env.local)
  node scripts/check-env-file.mjs .env.local
fi

# --- 4. Demo verisi ve test yöneticisi
echo "== demo verisi ve yönetici"
PGOPTIONS='-c app.allow_demo_seed=on' psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f supabase/seed.sql > /dev/null
deger() { node --env-file=.env.local -p "process.env.$1 ?? ''"; }
if [ -n "$(deger E2E_ADMIN_EMAIL)" ] && [ -n "$(deger E2E_ADMIN_PASSWORD)" ]; then
  npm run --silent create-admin -- "$(deger E2E_ADMIN_EMAIL)" "$(deger E2E_ADMIN_PASSWORD)" --role=owner --super-admin > /dev/null
  # Tarayıcı testleri platform girişini kodsuz yapar; bayrak yalnız bu yerel veritabanında kapanır
  psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -c "update public.platform_settings set require_platform_admin_mfa = false where id"
else
  echo "! .env.local içinde E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD yok; yönetici oluşturulmadı (npm run create-admin)"
fi
if [ $SUNUCULAR = 0 ]; then echo "TAMAM: yerel veritabanı hazır, şema depoyla aynı"; exit 0; fi

# --- 5. Taze derleme ve iki sunucu (eski .next kullanılmaz)
rm -rf ./.next "$DIR"
mkdir -p "$DIR/ikinci"
echo "== derleme (ikinci sunucu)"
KARAY_HOSTS=$KARAY_AD npm run --silent build > "$DIR/derleme2.log" 2>&1 || dur "Derleme düştü: $DIR/derleme2.log"
tar -cf - --exclude=./node_modules --exclude=./.next . | tar -xf - -C "$DIR/ikinci"
ln -s "$PWD/node_modules" "$DIR/ikinci/node_modules"
mv .next "$DIR/ikinci/.next"
echo "== derleme (ilk sunucu)"
npm run --silent build > "$DIR/derleme1.log" 2>&1 || dur "Derleme düştü: $DIR/derleme1.log"
set -m   # her sunucu kendi süreç grubunda: durdurma tek seferde
npm start -- -p "$P1" > "$DIR/sunucu1.log" 2>&1 < /dev/null &
echo $! > "$DIR/sunucu1.pid"
(cd "$DIR/ikinci" && KARAY_HOSTS=$KARAY_AD exec npm start -- -p "$P2") > "$DIR/sunucu2.log" 2>&1 < /dev/null &
echo $! > "$DIR/sunucu2.pid"
set +m
disown -a

# --- 6. Son kontrol
for p in "$P1" "$P2"; do
  timeout 60 bash -c "until curl -fs -o /dev/null http://localhost:$p/api/health; do sleep 1; done" || dur "$p portundaki sunucu açılmadı (günlük: $DIR)"
done
echo "TAMAM: veritabanı şeması depoyla aynı; http://localhost:$P1 ve http://localhost:$P2 yanıt veriyor"
echo "Yönetici: .env.local › E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD. Kapatmak: npm run yerel:durdur"
