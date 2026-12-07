-- =============================================================================
-- Satış aşamaları, Kanban ve zaman çizelgesi (supabase/pending/20261215000001_sales_pipeline.sql, P2-B, SP) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Yeni tablolar (aşamalar, aşama geçmişi) ve RLS' as kontrol, (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('pipeline_stages', 'lead_stage_events') and c.relrowsecurity)::text as deger,
         case when (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('pipeline_stages', 'lead_stage_events') and c.relrowsecurity) = 2 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Tetikleyiciler: aşama kuralı, aşama geçmişi, aşama yönetimi koruması, yeni ofis tohumu',
         (exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'leads_stage_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'leads_after_stage_change' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_pipeline_stage_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'pipeline_stages') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'organizations_pipeline_stages' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'organizations'))::text, case when exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'leads_stage_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'leads_after_stage_change' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_pipeline_stage_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'pipeline_stages') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'organizations_pipeline_stages' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'organizations') then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Her ofiste 8 standart aşama (eksik ofis sayısı)',
         case when to_regclass('public.pipeline_stages') is null then 'tablo yok' else (select count(*) from public.organizations o where (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.pipeline_stages where system_key is not null and organization_id = ''' || o.id || '''', false, false, '') columns n text path 'n') x limit 1) <> 8)::text end,
         case when to_regclass('public.pipeline_stages') is null then 'HATA' when (select count(*) from public.organizations o where (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.pipeline_stages where system_key is not null and organization_id = ''' || o.id || '''', false, false, '') columns n text path 'n') x limit 1) <> 8) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Aşamasız açık talep (0 olmalı)',
         (select count(*) from public.leads l where l.deleted_at is null and l.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up')
            and (to_jsonb(l) ->> 'stage_id') is null)::text,
         case when (select count(*) from public.leads l where l.deleted_at is null and l.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up')
                      and (to_jsonb(l) ->> 'stage_id') is null) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Durum ile aşama tutarlı (standart açık aşamada farklı durumda talep)',
         (select count(*) from public.leads l where l.deleted_at is null and (to_jsonb(l) ->> 'stage_id') is not null
            and exists (select 1 from xmltable('/table/row' passing query_to_xml('select id::text as id, system_key as k from public.pipeline_stages where system_key in (''new'',''contacted'',''meeting'',''appointment'',''follow_up'')', false, false, '')
                          columns id text path 'id', k text path 'k') s where s.id = to_jsonb(l) ->> 'stage_id' and s.k <> l.status::text))::text,
         case when (select count(*) from public.leads l where l.deleted_at is null and (to_jsonb(l) ->> 'stage_id') is not null
            and exists (select 1 from xmltable('/table/row' passing query_to_xml('select id::text as id, system_key as k from public.pipeline_stages where system_key in (''new'',''contacted'',''meeting'',''appointment'',''follow_up'')', false, false, '')
                          columns id text path 'id', k text path 'k') s where s.id = to_jsonb(l) ->> 'stage_id' and s.k <> l.status::text)) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'leads_stage_guard(): security definer, boş search_path, gövde özeti',
         coalesce((select case when p.prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(p.proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.leads_stage_guard()')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.leads_stage_guard()') and p.prosecdef and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'fb1c63e582d1ca6d1376c4580c771709') then 'TAMAM' else 'HATA' end
  union all
  select 7, 'Yetkiler: aşama geçmişi istemciden yazılamaz · tohumlama istemciye kapalı · ziyaretçi taşıyamaz',
         case when to_regclass('public.lead_stage_events') is null then 'tablo yok'
              else has_table_privilege('authenticated', 'public.lead_stage_events', 'insert')::text || ' · '
                   || has_function_privilege('authenticated', 'public.seed_pipeline_stages(uuid)', 'execute')::text || ' · '
                   || has_function_privilege('anon', 'public.crm_move_lead(uuid,uuid,integer,uuid,text,text)', 'execute')::text end,
         case when to_regclass('public.lead_stage_events') is not null
                and not has_table_privilege('authenticated', 'public.lead_stage_events', 'insert')
                and not has_table_privilege('authenticated', 'public.lead_stage_events', 'update')
                and not has_function_privilege('authenticated', 'public.seed_pipeline_stages(uuid)', 'execute')
                and not has_function_privilege('anon', 'public.crm_move_lead(uuid,uuid,integer,uuid,text,text)', 'execute') then 'TAMAM' else 'HATA' end
  union all
  select 11, 'Pano ve özet indeksleri; güncelleme zamanı tetikleyicisi yeniden etkin',
         ((to_regclass('public.leads_board_open_idx') is not null and to_regclass('public.leads_outcome_recent_idx') is not null)::text || ' · '
          || coalesce((select t.tgenabled::text from pg_trigger t where t.tgrelid = to_regclass('public.leads') and t.tgname = 'leads_updated_at'), 'yok')),
         case when to_regclass('public.leads_board_open_idx') is not null and to_regclass('public.leads_outcome_recent_idx') is not null
                and exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.leads') and t.tgname = 'leads_updated_at' and t.tgenabled = 'O')
                and not exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.leads') and not t.tgisinternal and t.tgenabled <> 'O'
                                  and t.tgname in ('leads_stage_guard', 'leads_after_stage_change'))
              then 'TAMAM' else 'HATA' end
  union all
  select 8, 'Aşama geçmişi kaydı (geçiş sırasında yazılmamalı: 0)',
         coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.lead_stage_events', false, false, '') columns n text path 'n') x limit 1)::text, 'tablo yok'),
         'BİLGİ: uygulamadan hemen sonra 0 olmalı (mevcut talepler geçmiş kaydı oluşturmadan yerleşir)'
  union all
  select 10, 'Talep sayısı ve en son güncelleme (02 satır 2 ve 4 ile aynı olmalı)',
         (select count(*) from public.leads)::text || ' · ' || coalesce((select max(updated_at)::text from public.leads), '—'),
         'BİLGİ: 02 çıktısıyla karşılaştırın (veri ve güncelleme zamanı değişmez)'
  union all
  select 9, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
