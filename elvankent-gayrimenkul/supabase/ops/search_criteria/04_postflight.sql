-- =============================================================================
-- Yapılandırılmış müşteri talep (arama) kriterleri (supabase/pending/20261222000001_search_criteria.sql, P2-D, SC) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Yeni tablolar (kriter, konum, geçmiş) ve RLS' as kontrol, (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('search_criteria', 'search_criteria_locations', 'search_criteria_events') and c.relrowsecurity)::text as deger,
         case when (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('search_criteria', 'search_criteria_locations', 'search_criteria_events') and c.relrowsecurity) = 3 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Tetikleyiciler: yapı kuralı, abonelik (aa0), paket (aa1), düzenleme kilidi (aa2), konum, birleştirme / anonimleştirme',
         (exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_search_criteria_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_search_criteria_location_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria_locations') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'customers_search_criteria_follow' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'customers'))::text, case when exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_search_criteria_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_search_criteria_location_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria_locations') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'customers_search_criteria_follow' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'customers') then 'TAMAM' else 'HATA' end
  union all
  select 3, '_crm_criteria_write(): security definer, boş search_path, gövde özeti',
         coalesce((select case when p.prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(p.proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_criteria_write(public.search_criteria,jsonb,text,uuid)')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public._crm_criteria_write(public.search_criteria,jsonb,text,uuid)') and p.prosecdef and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'f5c7db77af482e44fb0c7a7ca2bf4728') then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Yetkiler: istemci tablolara yazamaz · ziyaretçi formu yalnız sunucu · panel RPC açık',
         case when to_regclass('public.search_criteria') is null then 'tablo yok' else (not has_table_privilege('authenticated', 'public.search_criteria', 'insert') and not has_table_privilege('authenticated', 'public.search_criteria', 'update')
                and not has_table_privilege('authenticated', 'public.search_criteria_locations', 'insert') and not has_table_privilege('authenticated', 'public.search_criteria_events', 'insert')
                and not has_function_privilege('anon', 'public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)', 'execute')
                and not has_function_privilege('authenticated', 'public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_save_criteria(uuid,uuid,uuid,integer,uuid,jsonb)', 'execute'))::text end,
         case when to_regclass('public.search_criteria') is not null and not has_table_privilege('authenticated', 'public.search_criteria', 'insert') and not has_table_privilege('authenticated', 'public.search_criteria', 'update')
                and not has_table_privilege('authenticated', 'public.search_criteria_locations', 'insert') and not has_table_privilege('authenticated', 'public.search_criteria_events', 'insert')
                and not has_function_privilege('anon', 'public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)', 'execute')
                and not has_function_privilege('authenticated', 'public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_save_criteria(uuid,uuid,uuid,integer,uuid,jsonb)', 'execute') then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Paket matrisi: crm.requests üç pakette', (select count(*) from public.plan_features where feature_key = 'crm.requests')::text,
         case when (select count(*) from public.plan_features where feature_key = 'crm.requests') = 3 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Kriter sayısı (geçişte 0 olmalı)', coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.search_criteria', false, false, '') columns n text path 'n') x limit 1)::text, 'tablo yok'),
         'BİLGİ: uygulamadan hemen sonra 0 (mevcut talepler otomatik dönüştürülmez)'
  union all
  select 7, 'Müşteri / talep sayısı ve son güncelleme (02 satır 2 ve 3 ile aynı olmalı)',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' · '
           || coalesce((select max(updated_at)::text from public.customers), '—') || ' · ' || coalesce((select max(updated_at)::text from public.leads), '—'),
         'BİLGİ: 02 çıktısıyla karşılaştırın (veri değişmez)'
  union all
  select 8, 'Serbest metin talep alanları (02 satır 4 ile aynı olmalı)',
         (select count(*) from public.leads where budget_min is not null or budget_max is not null or desired_location is not null)::text, 'BİLGİ'
  union all
  select 9, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
