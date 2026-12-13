-- =============================================================================
-- Takvim ve sabah özeti (supabase/pending/20270105000001_calendar_digest.sql, P2-C2, CD) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Yeni tablolar (tercih, gönderim kaydı) ve RLS' as kontrol, (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('digest_prefs', 'digest_runs') and c.relrowsecurity)::text as deger,
         case when (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('digest_prefs', 'digest_runs') and c.relrowsecurity) = 2 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Fonksiyonlar: uygunluk, tercih, al / içerik / bitir', (to_regprocedure('public.digest_eligible(uuid,uuid)') is not null and to_regprocedure('public.crm_set_morning_digest(uuid,boolean)') is not null and to_regprocedure('public.digest_claim(timestamp with time zone,integer)') is not null and to_regprocedure('public.digest_compose(bigint)') is not null and to_regprocedure('public.digest_finish(bigint,text,text,jsonb)') is not null)::text, case when to_regprocedure('public.digest_eligible(uuid,uuid)') is not null and to_regprocedure('public.crm_set_morning_digest(uuid,boolean)') is not null and to_regprocedure('public.digest_claim(timestamp with time zone,integer)') is not null and to_regprocedure('public.digest_compose(bigint)') is not null and to_regprocedure('public.digest_finish(bigint,text,text,jsonb)') is not null then 'TAMAM' else 'HATA' end
  union all
  select 3, 'digest_claim(): security definer, boş search_path, gövde özeti',
         coalesce((select case when p.prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(p.proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_claim(timestamp with time zone,integer)')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.digest_claim(timestamp with time zone,integer)') and p.prosecdef and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '519a58c6f9cfa84394880cb6695b1993') then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Yetkiler: istemci tercihe doğrudan yazamaz · gönderim fonksiyonları yalnız sunucu · tercih RPC açık',
         case when to_regclass('public.digest_runs') is null then 'tablo yok' else (not has_table_privilege('authenticated', 'public.digest_prefs', 'insert') and not has_table_privilege('authenticated', 'public.digest_prefs', 'update')
                and not has_table_privilege('authenticated', 'public.digest_runs', 'select') and not has_table_privilege('anon', 'public.digest_prefs', 'select')
                and not has_function_privilege('authenticated', 'public.digest_claim(timestamp with time zone,integer)', 'execute') and not has_function_privilege('authenticated', 'public.digest_compose(bigint)', 'execute')
                and not has_function_privilege('authenticated', 'public.digest_finish(bigint,text,text,jsonb)', 'execute')
                and not has_function_privilege('anon', 'public.crm_set_morning_digest(uuid,boolean)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_set_morning_digest(uuid,boolean)', 'execute'))::text end,
         case when to_regclass('public.digest_runs') is not null and not has_table_privilege('authenticated', 'public.digest_prefs', 'insert') and not has_table_privilege('authenticated', 'public.digest_prefs', 'update')
                and not has_table_privilege('authenticated', 'public.digest_runs', 'select') and not has_table_privilege('anon', 'public.digest_prefs', 'select')
                and not has_function_privilege('authenticated', 'public.digest_claim(timestamp with time zone,integer)', 'execute') and not has_function_privilege('authenticated', 'public.digest_compose(bigint)', 'execute')
                and not has_function_privilege('authenticated', 'public.digest_finish(bigint,text,text,jsonb)', 'execute')
                and not has_function_privilege('anon', 'public.crm_set_morning_digest(uuid,boolean)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_set_morning_digest(uuid,boolean)', 'execute') then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Paket: notify.morning_digest yalnız Profesyonel ve Kurumsal',
         (select string_agg(pf.plan_id, ', ' order by pf.plan_id) from public.plan_features pf where pf.feature_key = 'notify.morning_digest'),
         case when ((select count(*) from public.plan_features where feature_key = 'notify.morning_digest') = 2
                and not exists (select 1 from public.plan_features where feature_key = 'notify.morning_digest' and plan_id = 'baslangic')) then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Tercih / gönderim kaydı sayısı (geçişte 0 olmalı — varsayılan KAPALI)',
         coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.digest_prefs', false, false, '') columns n text path 'n') x limit 1)::text, 'tablo yok') || ' / ' || coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.digest_runs', false, false, '') columns n text path 'n') x limit 1)::text, 'tablo yok'), 'BİLGİ: uygulamadan hemen sonra 0 / 0'
  union all
  select 7, 'Müşteri / talep / randevu / görev sayısı (02 satır 2 ile aynı olmalı)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
           || ' / ' || coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.tasks', false, false, '') columns n text path 'n') x limit 1)::text, '—'), 'BİLGİ'
  union all
  select 8, 'Son randevu / talep güncellemesi (02 satır 3 ile aynı olmalı)', coalesce((select max(updated_at)::text from public.appointments), '—') || ' · ' || coalesce((select max(updated_at)::text from public.leads), '—'), 'BİLGİ'
  union all
  select 9, 'Paket satırı sayısı (02 satır 4 + 2 olmalı)', (select count(*) from public.plan_features)::text, 'BİLGİ'
  union all
  select 10, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
