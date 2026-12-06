-- =============================================================================
-- Müşteri yönetimi ve danışman görünürlüğü (supabase/pending/20261209000001_customer_management.sql, P2-A, CM) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Yeni tablolar (ayar, ek iletişim, etiket, etiket bağlantısı, silme defteri) ve RLS' as kontrol,
         (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('crm_settings', 'customer_contacts', 'customer_tags', 'customer_tag_links', 'privacy_erasure_ledger') and c.relrowsecurity)::text as deger,
         case when (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('crm_settings', 'customer_contacts', 'customer_tags', 'customer_tag_links', 'privacy_erasure_ledger') and c.relrowsecurity) = 5 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Kısayıcı görünürlük politikaları (müşteri, talep, randevu, etkinlik, seçki, seçki kalemi, iletişim, etiket)',
         (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace and not p.polpermissive and p.polname in ('crm_scope', 'crm_customer_scope', 'crm_customer_scope_update'))::text,
         case when (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace and not p.polpermissive and p.polname in ('crm_scope', 'crm_customer_scope', 'crm_customer_scope_update')) = 12 then 'TAMAM (12)' else 'HATA' end
  union all
  select 3, 'Atama kuralı tetikleyicileri (müşteri, talep, randevu) ve müşteri atama üyelik denetimi',
         (select count(*) from pg_trigger t where t.tgname = 'ab_crm_scope_guard' and not t.tgisinternal and t.tgenabled = 'O')::text || ' · ' || (select count(*) from pg_trigger t where t.tgname = 'customers_assignee_guard' and not t.tgisinternal)::text,
         case when (select count(*) from pg_trigger t where t.tgname = 'ab_crm_scope_guard' and not t.tgisinternal and t.tgenabled = 'O') = 3 and exists (select 1 from pg_trigger t where t.tgname = 'customers_assignee_guard' and not t.tgisinternal) then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Her ofisin görünürlük ayarı var (eksik ofis sayısı)',
         case when to_regclass('public.crm_settings') is null then 'yok' else (select count(*) from public.organizations o where o.id not in (select x.id::uuid from xmltable('/table/row' passing query_to_xml('select organization_id as id from public.crm_settings', false, false, '') columns id text path 'id') x))::text end,
         case when to_regclass('public.crm_settings') is null then 'HATA: tablo yok'
              when (select count(*) from public.organizations o where o.id not in (select x.id::uuid from xmltable('/table/row' passing query_to_xml('select organization_id as id from public.crm_settings', false, false, '') columns id text path 'id') x)) = 0 then 'TAMAM'
              else 'HATA' end
  union all
  select 5, 'Görünürlük dağılımı: all / own / own_pool',
         case when to_regclass('public.crm_settings') is null then 'yok' else (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.crm_settings where agent_scope = ''all''', false, false, '') columns n text path 'n') x limit 1)::text || ' / ' || (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.crm_settings where agent_scope = ''own''', false, false, '') columns n text path 'n') x limit 1)::text || ' / ' || (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.crm_settings where agent_scope = ''own_pool''', false, false, '') columns n text path 'n') x limit 1)::text end,
         'BİLGİ: uygulamadan hemen sonra bütün mevcut ofisler all olmalı (davranış değişmez); own yalnız yeni ofislerde'
  union all
  select 6, 'crm_customer_visible(): security definer, boş search_path, gövde özeti',
         coalesce((select case when p.prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(p.proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)') and p.prosecdef and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '23f79dfebc0a28c7b1da89f4d5751a71') then 'TAMAM' else 'HATA' end
  union all
  select 7, 'Düzenleme kilidi (P2-0) KVKK istisnasıyla güncel — entitlement_edit_guard gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.entitlement_edit_guard()')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.entitlement_edit_guard()')) = '9c688b80b4bfa4d302b7ff80b3fdfc73' then 'TAMAM' else 'HATA' end
  union all
  select 8, 'Yetkiler: iç fonksiyon istemciye kapalı · defter istemciden yazılamaz · ziyaretçi kişisel veri indiremez',
         has_function_privilege('authenticated', 'public._crm_anonymize_core(uuid)', 'execute')::text || ' · '
           || case when to_regclass('public.privacy_erasure_ledger') is null then 'yok' else has_table_privilege('authenticated', 'public.privacy_erasure_ledger', 'insert')::text end || ' · '
           || has_function_privilege('anon', 'public.crm_customer_export(uuid)', 'execute')::text,
         case when not has_function_privilege('authenticated', 'public._crm_anonymize_core(uuid)', 'execute')
                and not has_function_privilege('authenticated', 'public.privacy_reapply_erasures()', 'execute')
                and to_regclass('public.privacy_erasure_ledger') is not null
                and not has_table_privilege('authenticated', 'public.privacy_erasure_ledger', 'insert')
                and not has_function_privilege('anon', 'public.crm_customer_export(uuid)', 'execute') then 'TAMAM' else 'HATA' end
  union all
  select 10, 'Müşteri / talep / randevu sayısı (02 satır 4 ile aynı olmalı: veri değişmez)',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text,
         'BİLGİ: 02 çıktısının 4. satırıyla karşılaştırın'
  union all
  select 9, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
