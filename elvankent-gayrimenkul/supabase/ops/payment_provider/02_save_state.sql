-- =============================================================================
-- Ödeme sağlayıcısı çekirdeği (supabase/pending/20270531000001_payment_provider.sql, P6-1, PP) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı ve bayrak değeri yazar (kurum adı, kimlik ya da kişisel veri yok). 04 ile karşılaştırılır: sayılar değişmemeli.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET PP uygulanmış mı (org_billing_profiles)', (to_regclass('public.org_billing_profiles') is not null)::text
  union all
  select 3, 'KAYDET bayraklar: enforce_subscription_policy / enforce_feature_matrix / enforce_subscription_limits (bu betik DEĞİŞTİRMEZ)',
         coalesce((select x.n from xmltable('/table/row' passing query_to_xml(
           'select concat_ws('' / '', ' ||
             (select string_agg(case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'platform_settings' and c.column_name = k.col)
                                     then k.col || '::text' else '''yok''' end, ', ' order by k.o)
                from (values (1, 'enforce_subscription_policy'), (2, 'enforce_feature_matrix'), (3, 'enforce_subscription_limits')) k(o, col))
           || ') as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'satır yok')
  union all
  select 4, 'KAYDET abonelik satırı sayısı (durum: sayı)',
         coalesce((select string_agg(s.status::text || ': ' || s.n::text, ', ' order by s.status::text)
                     from (select status, count(*) as n from public.subscriptions group by status) s), 'yok')
  union all
  select 5, 'KAYDET ödeme olayı sayısı (toplam / manual dışı)',
         case when to_regclass('public.subscription_payment_events') is null then 'tablo yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml(
                     'select count(*)::text || '' / '' || count(*) filter (where provider <> ''manual'')::text as n from public.subscription_payment_events',
                     false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
