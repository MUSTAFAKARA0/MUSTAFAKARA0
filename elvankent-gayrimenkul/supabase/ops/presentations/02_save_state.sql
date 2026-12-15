-- =============================================================================
-- KARAYS Akıllı Sunum (supabase/pending/20270301000001_presentations.sql, P4-1, PS) — 2/5 DURUM KAYDI
--
-- Eski bağlantı sayımı da buradadır (geçiş TEK YÖNLÜDÜR; toplu iptal kararı bu sayılara göre verilir). Anahtar, başlık, müşteri
-- bilgisi DÖNDÜRMEZ; yalnız sayılar.
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET present_get var mı' as ad, (to_regprocedure('public.present_get(text,bytea)') is not null)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep / ilan / seçki / bildirim sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.collections)::text || ' / ' || (select count(*) from public.notifications)::text
  union all
  select 3, 'KAYDET seçki bağlantıları: toplam / düz anahtarlı (geçişte özetlenecek) / süresiz (90 gün verilecek) / iptal / süresi geçmiş / hiç açılmamış',
         (select count(*)::text || ' / ' || count(*) filter (where c.token is not null)::text || ' / ' || count(*) filter (where c.expires_at is null)::text || ' / '
              || count(*) filter (where c.revoked_at is not null)::text || ' / ' || count(*) filter (where c.expires_at < now())::text || ' / '
              || count(*) filter (where c.view_count = 0)::text from public.collections c)
  union all
  select 4, 'KAYDET seçkisi olan kurum sayısı / son 30 günde açılmış seçki', (select count(distinct c.organization_id)::text || ' / ' || count(*) filter (where c.last_viewed_at > now() - interval '30 days')::text from public.collections c)
  union all
  select 5, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
