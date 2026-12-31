#!/usr/bin/env bash
# O-5 runbook provasi: supabase/ops/<runbook>/ betiklerini YEREL veritabaninda tekrarlanabilir sekilde dener.
#
#   DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres bash scripts/rehearse-runbooks.sh
#
# Her runbook icin sira: 01 -> 02 -> 03 -> 04 -> 05 -> 01 -> 03 -> 04 (03b_validate.sql varsa son 03'ten sonra).
# Kontroller: 01/04 ciktilarinda DUR yok (04'te HATA da yok); ilk 01 ile geri donus sonrasi 01 ciktisi AYNI.
# Son durum: her runbook yeniden uygulanmis (03 en son) = "tum bekleyenler uygulanmis".
# Negatif kontrol: temiz veritabaninda ops02_limits/03, quota_lock yokken HATA vermeli ve iz birakmamali.
# Yalnizca 127.0.0.1 / localhost kabul edilir; hicbir uzak veritabanina baglanilmaz. Sorgu parametresi
# (?host=, ?hostaddr=, ?service=) libpq'da ana makineyi degistirebildigi icin hic kabul edilmez.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

: "${DB_URL:?DB_URL tanimli degil (yerel Supabase: supabase status -o env)}"
if [[ ! "$DB_URL" =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost)(:[0-9]+)?(/[A-Za-z0-9_]+)?$ ]]; then
  echo "HATA: DB_URL yerel degil (yalnizca 127.0.0.1 / localhost); runbook provasi uzak veritabaninda calismaz" >&2
  exit 2
fi

OPS=supabase/ops
RUNBOOKS=(quota_lock ops02_limits media_quota_lock company_name media_finalize_rpc media_privileges media_storage_slots media_stray_sweep media_size_guard tenant_member_guard license_no pilot_trial_end org_setup tenant_hardening platform_admin_mfa subscription_entitlements feature_matrix customer_management sales_pipeline search_criteria tasks_today calendar_digest activity_integrity crm_analytics customer_assign match_core assignment_scope match_events presentations task_scope member_admin_guard task_notify_scope privilege_cleanup member_invites demand_radar demand_radar_gap subscription_term payment_provider payment_extension lead_note_anonymize social_url_scheme password_flag password_flag_gate privacy_minimize price_drop_rule trial_plan_change presentation_request_assign list_indexes task_read_fast location_privacy form_safety crm_integrity platform_exposure location_data notification_audit_fix site_visibility location_places site_only extension_type payment_refund listing_fields site_closed_guard neighborhood_points fee_currency listing_embeds task_repeat demand_radar_list real_office_console)
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

sql() { psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q "$@"; }
fail() { echo "HATA: $*" >&2; exit 1; }

# Adim calistirir; cikti $OUT/<runbook>.<etiket>.out dosyasina yazilir
step() { # runbook dosya etiket
  local rb="$1" file="$2" label="$3"
  echo "  - $rb/$file ($label)"
  # 01/02/04 "yalnizca okur": salt okunur oturumda calisir, bir yazma eklenirse prova kirmizi olur
  local ro=""
  case "$file" in 01_*|02_*|04_*) ro="-c default_transaction_read_only=on" ;; esac
  PGOPTIONS="$ro" sql -f "$OPS/$rb/$file" >"$OUT/$rb.$label.out" 2>"$OUT/$rb.$label.err" || {
    cat "$OUT/$rb.$label.err" >&2
    fail "$rb/$file ($label) basarisiz"
  }
}
no_dur() { # runbook etiket [HATA da yasak]
  if grep -Eq '\bDUR\b' "$OUT/$1.$2.out"; then cat "$OUT/$1.$2.out" >&2; fail "$1 ($2) ciktisinda DUR var"; fi
  if [ "${3:-}" = hata ] && grep -Eq '\bHATA\b' "$OUT/$1.$2.out"; then cat "$OUT/$1.$2.out" >&2; fail "$1 ($2) ciktisinda HATA var"; fi
}

# --- Negatif kontrol (temiz durumda, quota_lock'tan ONCE) --------------------------------------------------
if [ -f "$OPS/ops02_limits/03_apply.sql" ]; then
  echo "== negatif kontrol: quota_lock yokken ops02_limits/03 reddedilmeli"
  col="select count(*) from information_schema.columns where table_schema='public' and table_name='platform_settings' and column_name='enforce_subscription_limits'"
  trg="select count(*) from pg_trigger where tgname='aa_quota_lock' and not tgisinternal"
  c_col="$(sql -Atc "$col")" || fail "veritabani okunamadi (negatif kontrol)"
  c_trg="$(sql -Atc "$trg")" || fail "veritabani okunamadi (negatif kontrol)"
  if [ "$c_col" != 0 ] || [ "$c_trg" != 0 ]; then
    # Prova yalnizca temiz (yalnizca migration + seed) veritabaninda anlamlidir: 05 sonrasi 01 ilk 01 ile karsilastirilir
    fail "prova temiz veritabani gerektirir (bekleyen dosyalar uygulanmis). Yerelde once: supabase db reset ve seed"
  else
    if sql -f "$OPS/ops02_limits/03_apply.sql" >"$OUT/neg.out" 2>"$OUT/neg.err"; then
      fail "ops02_limits/03 quota_lock yokken BASARILI oldu (reddedilmeliydi)"
    fi
    grep -q 'aa_quota_lock eksik' "$OUT/neg.err" || { cat "$OUT/neg.err" >&2; fail "ops02_limits/03 beklenen korumayla (aa_quota_lock eksik) reddedilmedi"; }
    [ "$(sql -Atc "$col")" = 0 ] || fail "reddedilen ops02_limits/03 sutun biraktı (enforce_subscription_limits)"
    echo "  tamam: reddedildi, iz yok"
    # Olumlu kontrol: DUR denetimi gercekten eslesiyor mu (quota_lock yokken media 01 DUR basmali)
    if [ -f "$OPS/media_quota_lock/01_preflight.sql" ]; then
      step media_quota_lock 01_preflight.sql control
      grep -Eq '\bDUR\b' "$OUT/media_quota_lock.control.out" || fail "olumlu kontrol: media_quota_lock/01 quota_lock yokken DUR basmadi"
      echo "  tamam: DUR denetimi eslesiyor (olumlu kontrol)"
    fi
  fi
fi

# --- Runbook donguleri --------------------------------------------------------------------------------------
ran=0
for rb in "${RUNBOOKS[@]}"; do
  if [ ! -d "$OPS/$rb" ]; then
    [ -z "${CI:-}" ] || fail "$OPS/$rb yok (CI'da tum runbook'lar bulunmali)"
    echo "== $rb: $OPS/$rb henuz yok, ATLANDI"
    continue
  fi
  echo "== $rb"
  step "$rb" 01_preflight.sql   pre1;  no_dur "$rb" pre1
  step "$rb" 02_save_state.sql  save
  step "$rb" 03_apply.sql       apply1
  step "$rb" 04_postflight.sql  post1;  no_dur "$rb" post1 hata
  step "$rb" 05_rollback.sql    rollback
  step "$rb" 01_preflight.sql   pre2;  no_dur "$rb" pre2
  diff -u "$OUT/$rb.pre1.out" "$OUT/$rb.pre2.out" >"$OUT/$rb.diff" || { cat "$OUT/$rb.diff" >&2; fail "$rb: geri donus sonrasi 01 ciktisi ilk 01 ile ayni degil"; }
  step "$rb" 03_apply.sql       apply2
  [ ! -f "$OPS/$rb/03b_validate.sql" ] || step "$rb" 03b_validate.sql validate
  step "$rb" 04_postflight.sql  post2;  no_dur "$rb" post2 hata
  ran=$((ran + 1))
done

# --- org_setup: eski I surumunden yukseltme provasi (canlida 30.11.2026'da goruldu) -----------------------------
# Eski surum = renk kilidi yok + adim siniri 0-4. 01 DUR basmamali, 03 yukseltmeli, 04 temiz olmali.
if [ -d "$OPS/org_setup" ]; then
  echo "== org_setup: eski I surumunden yukseltme"
  sql -c "begin;
    drop trigger if exists organization_settings_color_lock on public.organization_settings;
    drop function if exists public.organization_settings_color_lock();
    update public.organization_setup set step = least(step, 4);
    alter table public.organization_setup drop constraint organization_setup_step_check;
    alter table public.organization_setup add constraint organization_setup_step_check check (step between 0 and 4);
    commit;" >/dev/null || fail "org_setup eski surum benzetimi kurulamadi"
  step org_setup 01_preflight.sql  upg_pre;  no_dur org_setup upg_pre
  grep -q 'eski I surumu\|eski I sürümü' "$OUT/org_setup.upg_pre.out" || { cat "$OUT/org_setup.upg_pre.out" >&2; fail "org_setup/01 eski surumu tanimadi"; }
  step org_setup 03_apply.sql      upg_apply
  step org_setup 04_postflight.sql upg_post; no_dur org_setup upg_post hata
  echo "  tamam: eski surumden yukseltme"
fi

# --- password_flag_gate: on kosul (password_flag) yokken 01 DUR basar, 03 durur ve iz birakmaz -------------------------
if [ -d "$OPS/password_flag_gate" ]; then
  echo "== password_flag_gate: password_flag uygulanmamisken"
  step password_flag_gate 05_rollback.sql  neg_rb
  step password_flag      05_rollback.sql  neg_rb
  step password_flag_gate 01_preflight.sql neg_pre
  grep -q 'DUR: önce password_flag' "$OUT/password_flag_gate.neg_pre.out" || { cat "$OUT/password_flag_gate.neg_pre.out" >&2; fail "password_flag_gate/01 on kosul eksikken DUR basmadi"; }
  if sql -f "$OPS/password_flag_gate/03_apply.sql" >"$OUT/pfg.out" 2>"$OUT/pfg.err"; then fail "password_flag_gate/03 password_flag yokken BASARILI oldu (reddedilmeliydi)"; fi
  grep -q 'DUR: önce password_flag' "$OUT/pfg.err" || { cat "$OUT/pfg.err" >&2; fail "password_flag_gate/03 beklenen korumayla reddedilmedi"; }
  [ "$(sql -Atc "select count(*) from pg_proc where oid = 'public.user_org_ids(text)'::regprocedure and prosrc like '%password_change_required%'")" = 0 ] || fail "reddedilen password_flag_gate/03 iz birakti"
  step password_flag      03_apply.sql      neg_re
  step password_flag_gate 01_preflight.sql  neg_pre2;  no_dur password_flag_gate neg_pre2
  step password_flag_gate 03_apply.sql      neg_re
  step password_flag_gate 04_postflight.sql neg_post;  no_dur password_flag_gate neg_post hata
  echo "  tamam: 01 DUR, 03 reddedildi, iz yok; ikisi yeniden uygulandi"
fi

# --- task_read_fast: politika ya da RLS bilinen durumda degilken 01 DUR, 03 ve 05 durur, 04 HATA; hicbiri politikaya dokunmaz ---
# Her bozuk durum veritabaninda kurulur, denenir ve kayitli kosulla geri alinir (alter policy: kosul birebir geri yazilir).
if [ -d "$OPS/task_read_fast" ]; then
  echo "== task_read_fast: bozuk politika ve kapali RLS"
  trf_qual() { sql -Atc "select qual from pg_policies where schemaname = 'public' and tablename = '$1' and policyname = '$2'"; }
  trf_state() { sql -Atc "select (select string_agg(p::text, E'\n' order by p.tablename, p.policyname) from pg_policies p where p.schemaname = 'public' and p.tablename in ('tasks', 'customers'))
    || (select string_agg(relname || ':' || relrowsecurity, ',' order by relname) from pg_class where oid in ('public.tasks'::regclass, 'public.customers'::regclass))"; }
  trf_stops() { # etiket dosya: betik DUR ile durmali, politika ve RLS aynen kalmali
    local before; before="$(trf_state)"
    if sql -f "$OPS/task_read_fast/$2" >"$OUT/trf.out" 2>"$OUT/trf.err"; then fail "task_read_fast/$2 durmadi: $1"; fi
    grep -q 'DUR: ' "$OUT/trf.err" || { cat "$OUT/trf.err" >&2; fail "task_read_fast/$2 beklenen korumayla durmadi: $1"; }
    [ "$(trf_state)" = "$before" ] || fail "task_read_fast/$2 durdugu halde politika degisti: $1"
  }
  trf_broken() { # etiket bozma_SQL geri_alma_SQL [05 de durmali: evet]
    local clean; clean="$(trf_state)"
    sql -c "$2" >/dev/null || fail "task_read_fast: bozuk durum kurulamadi: $1"
    [ "$(trf_state)" != "$clean" ] || fail "task_read_fast: bozuk durum hicbir sey degistirmedi: $1"
    step task_read_fast 01_preflight.sql  neg_pre
    grep -Eq '\bDUR\b' "$OUT/task_read_fast.neg_pre.out" || { cat "$OUT/task_read_fast.neg_pre.out" >&2; fail "task_read_fast/01 DUR basmadi: $1"; }
    step task_read_fast 04_postflight.sql neg_post
    grep -Eq '\bHATA\b' "$OUT/task_read_fast.neg_post.out" || { cat "$OUT/task_read_fast.neg_post.out" >&2; fail "task_read_fast/04 HATA basmadi: $1"; }
    trf_stops "$1" 03_apply.sql
    [ "${4:-}" != evet ] || trf_stops "$1" 05_rollback.sql
    sql -c "$3" >/dev/null || fail "task_read_fast: bozuk durum geri alinamadi: $1"
    [ "$(trf_state)" = "$clean" ] || fail "task_read_fast: geri alma sonrasi durum ilk durumla ayni degil: $1"
    echo "  tamam: $1"
  }
  trf_scope="$(trf_qual customers crm_scope)"; trf_cread="$(trf_qual customers customers_read)"
  # 01, 03 ve 05 iki yazilista da sinanir; 04 eski yazilista zaten HATA verir, onun kaniti TQ turudur
  for form in TQ TS; do
    [ "$form" = TQ ] || step task_read_fast 05_rollback.sql neg_rb
    q="$(trf_qual tasks tasks_read)"
    back="alter policy tasks_read on public.tasks using ($q)"
    trf_broken "$form: tasks_read kosuluna 'or true' eklenmis" "alter policy tasks_read on public.tasks using (($q) or true)" "$back" evet
    trf_broken "$form: tasks_read elle sikilastirilmis" "alter policy tasks_read on public.tasks using (($q) and status <> 'done')" "$back" evet
    trf_broken "$form: tasks_read baska role de acik" "alter policy tasks_read on public.tasks to authenticated, anon" "alter policy tasks_read on public.tasks to authenticated" evet
    trf_broken "$form: tasks tablosunda RLS kapali" "alter table public.tasks disable row level security" "alter table public.tasks enable row level security" evet
    trf_broken "$form: customers crm_scope degismis" "alter policy crm_scope on public.customers using (($trf_scope) or source is not null)" "alter policy crm_scope on public.customers using ($trf_scope)"
    trf_broken "$form: customers_read degismis" "alter policy customers_read on public.customers using (($trf_cread) or true)" "alter policy customers_read on public.customers using ($trf_cread)"
    trf_broken "$form: customers tablosunda RLS kapali" "alter table public.customers disable row level security" "alter table public.customers enable row level security"
  done
  # Saglam semada (iki yazilis) kapilar acik kalir
  step task_read_fast 01_preflight.sql  neg_ok1; no_dur task_read_fast neg_ok1
  step task_read_fast 03_apply.sql      neg_re
  step task_read_fast 01_preflight.sql  neg_ok2; no_dur task_read_fast neg_ok2
  step task_read_fast 04_postflight.sql neg_ok3; no_dur task_read_fast neg_ok3 hata
  echo "  tamam: saglam semada 01 ve 04 temiz; yeniden uygulandi"
fi

# --- list_indexes: fotograf silme (once media_assets, sonra properties kilidi) surerken 03 karsilikli kilitlenmez ---------
if [ -d "$OPS/list_indexes" ]; then
  echo "== list_indexes: es zamanli fotograf silme sirasi"
  sql -c "begin; lock table public.media_assets in row exclusive mode; select pg_sleep(2); lock table public.properties in row exclusive mode; commit;" >"$OUT/lx.del.out" 2>&1 &
  lx_pid=$!
  # Oturum media_assets kilidini alana kadar beklenir (sabit sureye guvenilmez)
  for _ in $(seq 50); do
    [ "$(sql -Atc "select count(*) from pg_locks where relation = 'public.media_assets'::regclass and mode = 'RowExclusiveLock' and granted")" = 0 ] || break
    sleep 0.1
  done
  if ! sql -f "$OPS/list_indexes/03_apply.sql" >"$OUT/lx.out" 2>&1; then cat "$OUT/lx.out" >&2; wait "$lx_pid" || true; fail "list_indexes/03 es zamanli fotograf silmede dustu"; fi
  wait "$lx_pid" || { cat "$OUT/lx.del.out" >&2; fail "list_indexes/03 es zamanli fotograf silmeyi dusurdu"; }
  echo "  tamam: iki islem de bitti"
fi

# --- P2-F: geri donus veri varken DURUR (sessiz veri kaybi yok) ---------------------------------------------------
# Sentetik satir eklenir; 05 DUR ile durmali ve hicbir seyi kaldirmamali; satir silinir, nesneler yerinde kalir.
guard_check() { # runbook tablo ekleme_sql silme_kosulu beklenen_DUR_iletisi
  local rb="$1" tbl="$2" ins="$3" msg="$5"
  [ -d "$OPS/$rb" ] || return 0
  echo "== $rb: veri varken geri donus"
  sql -c "$ins" >/dev/null || fail "$rb: sentetik satir eklenemedi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/$rb/05_rollback.sql" >"$OUT/$rb.guard.out" 2>&1; then
    fail "$rb/05 veri varken DURMADI"
  fi
  grep -q "DUR: $msg" "$OUT/$rb.guard.out" || { cat "$OUT/$rb.guard.out" >&2; fail "$rb/05 beklenen DUR iletisini vermedi ($msg)"; }
  [ "$(sql -Atc "select to_regclass('public.$tbl') is not null")" = t ] || fail "$rb/05 durdugu halde $tbl kaldirildi"
  sql -c "delete from public.$tbl where $4" >/dev/null || fail "$rb: sentetik satir silinemedi"
  echo "  tamam: DUR, $tbl yerinde"
}
guard_check feature_matrix org_feature_grants \
  "insert into public.org_feature_grants (organization_id, feature_key, enabled, reason) select id, (select key from public.feature_catalog limit 1), true, 'p2f-prova' from public.organizations limit 1" \
  "reason = 'p2f-prova'" "ofise özel paket hakkı"
guard_check subscription_entitlements subscription_payment_events \
  "insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status) select id, 'prova', 'p2f-prova', 'pending' from public.organizations limit 1" \
  "provider_event_id = 'p2f-prova'" "ödeme olayı"
guard_check tasks_today tasks \
  "insert into public.tasks (organization_id, title) select id, 'p2f-prova' from public.organizations limit 1" \
  "title = 'p2f-prova'" "görev kaydı var"
guard_check member_invites organization_member_invites \
  "insert into public.organization_member_invites (organization_id, email, full_name, role, token_hash, status, expires_at) select id, 'g4-prova@example.test', 'G4 Prova', 'agent', encode(sha256('g4-prova'::bytea), 'hex'), 'revoked', now() + interval '1 day' from public.organizations limit 1" \
  "email = 'g4-prova@example.test'" "ekip daveti kaydı var"

guard_check payment_provider org_billing_profiles \
  "insert into public.org_billing_profiles (organization_id, legal_name, tax_kind, tax_number, address_line, billing_email) select id, 'P6 Prova', 'vkn', '1234567890', 'Prova adresi 1', 'p6-prova@example.test' from public.organizations limit 1" \
  "billing_email = 'p6-prova@example.test'" "fatura profili kaydı var"

guard_check match_events match_events \
  "begin; set local session_replication_role = replica;
   insert into public.customers (id, organization_id, full_name, phone) select '00000000-0000-4000-8000-00000000e301', id, 'p32-prova', '05550000000' from public.organizations limit 1;
   insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, currency) select '00000000-0000-4000-8000-00000000e302', organization_id, id, 'p32-prova', 'sale', 'TRY' from public.customers where id = '00000000-0000-4000-8000-00000000e301';
   insert into public.match_events (organization_id, criteria_id, property_id) select c.organization_id, c.id, (select p.id from public.properties p limit 1) from public.search_criteria c where c.id = '00000000-0000-4000-8000-00000000e302';
   commit;" \
  "criteria_id = '00000000-0000-4000-8000-00000000e302'" "eşleşme olayı"
sql -c "begin; set local session_replication_role = replica; delete from public.search_criteria where id = '00000000-0000-4000-8000-00000000e302'; delete from public.customers where id = '00000000-0000-4000-8000-00000000e301'; commit;" >/dev/null

# P4-1: sunum olayi varken 05 durur (anahtar gecisi zaten geri alinmaz; ziyaretci katmani da veri varken kaldirilmaz)
guard_check presentations collection_events \
  "begin; set local session_replication_role = replica;
   insert into public.collections (id, organization_id, title, token_hash, expires_at) select '00000000-0000-4000-8000-00000000e401', id, 'p41-prova', sha256('p41-prova'::bytea), now() + interval '1 day' from public.organizations limit 1;
   insert into public.collection_events (organization_id, collection_id, kind, visitor_key, event_day) select organization_id, id, 'open', sha256('p41-prova'::bytea), current_date from public.collections where id = '00000000-0000-4000-8000-00000000e401';
   commit;" \
  "collection_id = '00000000-0000-4000-8000-00000000e401'" "sunum olayı"
sql -c "delete from public.collections where id = '00000000-0000-4000-8000-00000000e401'" >/dev/null

# P5-1: ofise ozel analytics.demand hakki varken 05 durur (platform yoneticisinin kaydi sessizce silinmez)
guard_check demand_radar org_feature_grants \
  "insert into public.org_feature_grants (organization_id, feature_key, enabled, reason) select id, 'analytics.demand', true, 'p51-prova' from public.organizations limit 1" \
  "reason = 'p51-prova'" "ofise özel analytics.demand hakkı var"

# SO: isaretli ofis varken 05 durur (musteri verisi korumasi sessizce kalkmaz)
guard_check site_only org_feature_grants \
  "insert into public.org_feature_grants (organization_id, feature_key, enabled, reason) select id, 'org.site_only', true, 'so-prova' from public.organizations limit 1" \
  "reason = 'so-prova'" "yalnız site ve ilan kipinde ofis var"

# UT: odeme bilgisi yazili uzatma varken 05 durur; o satir silme izni (karays.ofis_silme) olmadan da silinemez
if [ -d "$OPS/extension_type" ]; then
  echo "== extension_type: veri varken geri donus ve silinemezlik"
  sql -c "insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, extension_type, amount, currency, paid_on) select id, 'manual', 'ut-prova', 'succeeded', 'bank_transfer', 1250.50, 'TRY', '2026-01-02' from public.organizations limit 1" >/dev/null || fail "extension_type: sentetik satir eklenemedi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/extension_type/05_rollback.sql" >"$OUT/ut.guard.out" 2>&1; then fail "extension_type/05 veri varken DURMADI"; fi
  grep -q "DUR: 1 elle uzatmanın ödeme bilgisi yazılı" "$OUT/ut.guard.out" || { cat "$OUT/ut.guard.out" >&2; fail "extension_type/05 beklenen DUR iletisini vermedi"; }
  if sql -c "delete from public.subscription_payment_events where provider_event_id = 'ut-prova'" >"$OUT/ut.del.out" 2>&1; then fail "extension_type: uzatma kaydi izinsiz silindi"; fi
  grep -q "extension_record_immutable" "$OUT/ut.del.out" || { cat "$OUT/ut.del.out" >&2; fail "extension_type: beklenen silme reddi gelmedi"; }
  sql -c "begin; select set_config('karays.ofis_silme', organization_id::text, true) from public.subscription_payment_events where provider_event_id = 'ut-prova'; delete from public.subscription_payment_events where provider_event_id = 'ut-prova'; commit;" >/dev/null || fail "extension_type: sentetik satir silinemedi"
  echo "  tamam: DUR, kayit izinsiz silinmedi"
fi

# IK: iade kaydi varken 05 durur; UT, ST ve H'nin 05'i bu paket kuruluyken durur; iade satiri izinsiz silinemez
if [ -d "$OPS/payment_refund" ]; then
  echo "== payment_refund: iade varken geri donus ve silinemezlik"
  sql -c "with e as (insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, extension_type, amount, currency, paid_on) select id, 'manual', 'ik-prova', 'succeeded', 'bank_transfer', 100, 'TRY', '2026-01-02' from public.organizations limit 1 returning id, organization_id)
    select 1 from e" >/dev/null || fail "payment_refund: sentetik odeme eklenemedi"
  sql -c "insert into public.subscription_extension_refunds (organization_id, event_id, refund_id, seq, amount, currency, refunded_on) select organization_id, id, id, 0, 40, 'TRY', '2026-01-03' from public.subscription_payment_events where provider_event_id = 'ik-prova'" >/dev/null || fail "payment_refund: sentetik iade eklenemedi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/payment_refund/05_rollback.sql" >"$OUT/ik.guard.out" 2>&1; then fail "payment_refund/05 iade varken DURMADI"; fi
  grep -q "DUR: 1 iade kaydı var" "$OUT/ik.guard.out" || { cat "$OUT/ik.guard.out" >&2; fail "payment_refund/05 beklenen DUR iletisini vermedi"; }
  if sql -c "delete from public.subscription_extension_refunds where amount = 40" >"$OUT/ik.del.out" 2>&1; then fail "payment_refund: iade kaydi izinsiz silindi"; fi
  grep -q "refund_record_immutable" "$OUT/ik.del.out" || { cat "$OUT/ik.del.out" >&2; fail "payment_refund: beklenen silme reddi gelmedi"; }
  sql -c "begin; select set_config('karays.ofis_silme', organization_id::text, true) from public.subscription_payment_events where provider_event_id = 'ik-prova'; delete from public.subscription_payment_events where provider_event_id = 'ik-prova'; commit;" >/dev/null || fail "payment_refund: sentetik satir silinemedi"
  # ST'nin 05'i daha once payment_provider yuzunden durur; H ve UT dogrudan bu paketi soyler
  for rb in extension_type pilot_trial_end; do
    if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/$rb/05_rollback.sql" >"$OUT/ik.$rb.out" 2>&1; then fail "$rb/05 payment_refund kuruluyken DURMADI"; fi
    grep -q "DUR: önce payment_refund (IK) geri alınır" "$OUT/ik.$rb.out" || { cat "$OUT/ik.$rb.out" >&2; fail "$rb/05 beklenen DUR iletisini vermedi"; }
  done
  echo "  tamam: DUR, kayit izinsiz silinmedi, dayandigi paketler geri alinamadi"
fi

# IA: yeni alanlardan biri dolu ya da satis gunu elle duzeltilmisken 05 durur (bilgi sessizce silinmez)
if [ -d "$OPS/listing_fields" ]; then
  echo "== listing_fields: veri varken geri donus"
  pid="$(sql -Atc "select id from public.properties where deleted_at is null and status = 'published' order by created_at, id limit 1")"
  [ -n "$pid" ] || fail "listing_fields: provada yayinda ilan yok"
  sql -c "update public.properties set energy_class = 'B' where id = '$pid'" >/dev/null || fail "listing_fields: sentetik alan yazilamadi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/listing_fields/05_rollback.sql" >"$OUT/ia.guard.out" 2>&1; then fail "listing_fields/05 dolu alan varken DURMADI"; fi
  grep -q "DUR: 1 ilanda yeni bilgi alanları dolu" "$OUT/ia.guard.out" || { cat "$OUT/ia.guard.out" >&2; fail "listing_fields/05 beklenen DUR iletisini vermedi"; }
  sql -c "begin; set local session_replication_role = replica; update public.properties set energy_class = null, closed_on = '2020-01-02' where id = '$pid'; commit;" >/dev/null || fail "listing_fields: sentetik gun yazilamadi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/listing_fields/05_rollback.sql" >"$OUT/ia.guard2.out" 2>&1; then fail "listing_fields/05 duzeltilmis gun varken DURMADI"; fi
  grep -q "DUR: 1 ilanda elle düzeltilmiş" "$OUT/ia.guard2.out" || { cat "$OUT/ia.guard2.out" >&2; fail "listing_fields/05 beklenen ikinci DUR iletisini vermedi"; }
  sql -c "begin; set local session_replication_role = replica; update public.properties set closed_on = null where id = '$pid'; commit;" >/dev/null || fail "listing_fields: sentetik gun silinemedi"
  echo "  tamam: iki durumda da DUR"
fi

# Aidat / depozito: ₺ disinda tutar varken 05 durur (sutun silinince tutar ₺ gorunurdu)
if [ -d "$OPS/fee_currency" ]; then
  echo "== fee_currency: veri varken geri donus"
  fc_id="$(sql -Atc "select id from public.properties where deposit is null order by id limit 1")"
  [ -n "$fc_id" ] || fail "fee_currency: provada ilan yok"
  sql -c "begin; set local session_replication_role = replica; update public.properties set deposit = 100, deposit_currency = 'USD' where id = '$fc_id'; commit;" >/dev/null || fail "fee_currency: sentetik tutar yazilamadi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/fee_currency/05_rollback.sql" >"$OUT/fc.guard.out" 2>&1; then fail "fee_currency/05 dovizli tutar varken DURMADI"; fi
  grep -q "DUR: 1 ilanda ₺ dışında" "$OUT/fc.guard.out" || { cat "$OUT/fc.guard.out" >&2; fail "fee_currency/05 beklenen DUR iletisini vermedi"; }
  sql -c "begin; set local session_replication_role = replica; update public.properties set deposit = null, deposit_currency = 'TRY' where id = '$fc_id'; commit;" >/dev/null || fail "fee_currency: sentetik tutar silinemedi"
  echo "  tamam: DUR, sutunlar yerinde"
fi

# Video ve sanal tur: yazilmis baglanti varken 05 durur (sutunla birlikte silinirdi)
if [ -d "$OPS/listing_embeds" ]; then
  echo "== listing_embeds: veri varken geri donus"
  le_id="$(sql -Atc "select id from public.properties where video_ref is null and tour_ref is null order by id limit 1")"
  [ -n "$le_id" ] || fail "listing_embeds: provada ilan yok"
  sql -c "begin; set local session_replication_role = replica; update public.properties set tour_ref = 'matterport:PROVA000000' where id = '$le_id'; commit;" >/dev/null || fail "listing_embeds: sentetik tur yazilamadi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/listing_embeds/05_rollback.sql" >"$OUT/le.guard.out" 2>&1; then fail "listing_embeds/05 veri varken DURMADI"; fi
  grep -q "DUR: 1 ilanda video ya da sanal tur var" "$OUT/le.guard.out" || { cat "$OUT/le.guard.out" >&2; fail "listing_embeds/05 beklenen DUR iletisini vermedi"; }
  sql -c "begin; set local session_replication_role = replica; update public.properties set tour_ref = null where id = '$le_id'; commit;" >/dev/null || fail "listing_embeds: sentetik tur silinemedi"
  echo "  tamam: DUR, sutunlar yerinde"
fi

# Tekrarlayan gorev varken 05 durur (tekrar bilgisi sutunla birlikte silinirdi); acik gorev ve sutunlar yerinde kalir
if [ -d "$OPS/task_repeat" ]; then
  echo "== task_repeat: veri varken geri donus"
  sql -c "insert into public.tasks (organization_id, title, due_at, repeat_rule) select id, 'tr-prova', now(), 'weekly' from public.organizations limit 1" >/dev/null || fail "task_repeat: sentetik gorev eklenemedi"
  if psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$OPS/task_repeat/05_rollback.sql" >"$OUT/tr.guard.out" 2>&1; then fail "task_repeat/05 tekrarlayan gorev varken DURMADI"; fi
  grep -q "DUR: 1 görevde tekrar bilgisi var" "$OUT/tr.guard.out" || { cat "$OUT/tr.guard.out" >&2; fail "task_repeat/05 beklenen DUR iletisini vermedi"; }
  [ "$(sql -Atc "delete from public.tasks where title = 'tr-prova' and repeat_rule = 'weekly' returning 1")" = 1 ] || fail "task_repeat: sentetik gorev silinemedi"
  echo "  tamam: DUR, sutunlar yerinde"
fi

[ "$ran" -gt 0 ] || fail "hicbir runbook calistirilmadi"
echo "TAMAM: $ran runbook denendi; hepsi yeniden uygulanmis durumda"
