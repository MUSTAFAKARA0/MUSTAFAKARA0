-- =============================================================================
-- Elle dönem uzatma (supabase/pending/20270607000001_payment_manual_extension.sql, P6-2, PX) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı ve bayrak değeri yazar (kurum adı, kimlik ya da kişisel veri yok). 04 ile karşılaştırılır: sayılar değişmemeli.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET PX uygulanmış mı (platform_extend_subscription)', (to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null)::text
  union all
  select 3, 'KAYDET bayraklar: accept_online_payments / enforce_subscription_policy / enforce_feature_matrix / enforce_subscription_limits (bu betik DEĞİŞTİRMEZ)',
         coalesce((select x.n from xmltable('/table/row' passing query_to_xml(
           'select concat_ws('' / '', ' ||
             (select string_agg(case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'platform_settings' and c.column_name = k.col)
                                     then k.col || '::text' else '''yok''' end, ', ' order by k.o)
                from (values (1, 'accept_online_payments'), (2, 'enforce_subscription_policy'), (3, 'enforce_feature_matrix'), (4, 'enforce_subscription_limits')) k(o, col))
           || ') as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'satır yok')
  union all
  select 4, 'KAYDET abonelik satırı sayısı (durum: sayı)',
         coalesce((select string_agg(s.status::text || ': ' || s.n::text, ', ' order by s.status::text)
                     from (select status, count(*) as n from public.subscriptions group by status) s), 'yok')
  union all
  select 5, 'KAYDET ödeme olayı sayısı (toplam / elle uzatma)',
         case when to_regclass('public.subscription_payment_events') is null then 'tablo yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml(
                     'select count(*)::text || '' / '' || count(*) filter (where provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events',
                     false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
