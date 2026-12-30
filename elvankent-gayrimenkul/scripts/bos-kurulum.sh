#!/usr/bin/env bash
# =============================================================================
# BOŞ bir veritabanına bugünkü tam şemayı tek seferde kurar: supabase/migrations → supabase/pending → son kontrol.
#
#   DB_URL=postgresql://… bash scripts/bos-kurulum.sh            yerel (127.0.0.1 / localhost)
#   DB_URL=postgresql://… bash scripts/bos-kurulum.sh --uzak     yeni açılmış, boş bir Supabase projesi
#
# public şemasında tek bir nesne bile varsa HİÇBİR ŞEY yapmadan durur (çıkış 3). Kurulu bir veritabanı bu betikle
# güncellenmez: orada her paket supabase/ops/<modül>/ adımlarıyla ayrı ayrı alınır (docs/VERITABANI_YAYIN_SURECI.md).
# Yarıda kalırsa veritabanı boş sayılmaz: yeni proje silinip yeniden açılır ya da yerelde "npm run yerel:durdur" çalıştırılır.
# Demo verisi, yönetici hesabı ve paket matrisi (supabase/ops/feature_matrix/06_activate.sql) bu betiğin işi değildir.
# SUPABASE_BIN: supabase komutu (varsayılan: supabase; sürüm 2.121.0).
# =============================================================================
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

: "${DB_URL:?DB_URL tanımlı değil}"
SB=${SUPABASE_BIN:-supabase}
UZAK=${1:-}
[ -z "$UZAK" ] || [ "$UZAK" = --uzak ] || { echo "✗ Bilinmeyen seçenek: $UZAK" >&2; exit 2; }
# Sorgu parametresi (?host=…) ana makineyi değiştirebildiği için kabul edilmez
[[ "$DB_URL" =~ ^postgres(ql)?://([^@/?]*@)?([A-Za-z0-9.-]+)(:[0-9]+)?/[A-Za-z0-9_]+$ ]] || { echo "✗ DB_URL biçimi tanınmadı (postgresql://KULLANICI:SIFRE@SUNUCU:PORT/postgres)" >&2; exit 2; }
SUNUCU=${BASH_REMATCH[3]}
case "$SUNUCU" in
  127.0.0.1 | localhost) ;;
  *)
    [ "$UZAK" = --uzak ] || { echo "✗ $SUNUCU yerel değil. Yeni ve boş bir proje için --uzak ekleyin." >&2; exit 2; }
    export PGSSLMODE=require ;;
esac
command -v psql > /dev/null || { echo "✗ psql yok" >&2; exit 2; }
command -v "$SB" > /dev/null || { echo "✗ Supabase CLI yok (sürüm 2.121.0; SETUP.md › Yerel Supabase)" >&2; exit 2; }

sql() { PGOPTIONS="-c client_min_messages=warning ${PGOPTIONS:-}" psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q "$@"; }
dolu=$(sql -Atc "select (select count(*) from pg_class where relnamespace = 'public'::regnamespace) + (select count(*) from pg_proc where pronamespace = 'public'::regnamespace)")
[ "$dolu" = 0 ] || { echo "✗ DURDU: veritabanı boş değil (public şemasında $dolu nesne var). Hiçbir şey değiştirilmedi." >&2; exit 3; }

# Supabase 30.05.2026'dan beri yeni projelerde yeni tabloya API yetkisini kendiliğinden vermiyor. Dosyalar bu yetkiye dayanır ve
# kapalı kalması gerekenleri tek tek kaldırır: yetki, ilk tablodan ÖNCE açılır. Kurulu şemada sonradan toplu yetki VERİLMEZ
# (bilerek kapatılanları da açar).
echo "== varsayılan tablo erişimi"
for tur in tables sequences functions; do
  sql -c "alter default privileges in schema public grant all on $tur to anon, authenticated, service_role"
done
echo "== temel dosyalar (supabase/migrations)"
"$SB" db push --db-url "$DB_URL" --yes
echo "== ek dosyalar (supabase/pending)"
n=0
for f in supabase/pending/*.sql; do
  sql -f "$f" > /dev/null || { echo "✗ $f uygulanamadı; kurulum yarım kaldı" >&2; exit 1; }
  n=$((n + 1))
done
echo "$n ek dosya uygulandı"
echo "== son kontrol"
sonuc=$(PGOPTIONS='-c default_transaction_read_only=on' sql -At -F ' · ' -f supabase/ops/kurulum_son_kontrol.sql)
echo "$sonuc"
grep -q '^1 · SONUÇ · TAMAM$' <<< "$sonuc" || { echo "✗ Son kontrol TAMAM değil" >&2; exit 1; }
