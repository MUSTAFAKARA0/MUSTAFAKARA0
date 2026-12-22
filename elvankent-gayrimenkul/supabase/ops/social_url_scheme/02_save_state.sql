-- =============================================================================
-- Sosyal bağlantı şeması: yalnız http(s) (supabase/pending/20270614000001_social_url_scheme.sql, SU) — M-01 — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez; bağlantı içeriği yazdırılmaz.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET organization_settings_social_url_guard var mı' as ad, (to_regprocedure('public.organization_settings_social_url_guard()') is not null)::text as deger
  union all
  select 2, 'KAYDET kurala uymayan sosyal bağlantısı olan ofis sayısı', (select count(*) from public.organization_settings s where exists (select 1 from (values (s.instagram_url), (s.facebook_url), (s.x_url), (s.youtube_url), (s.linkedin_url), (s.tiktok_url)) v(u) where u is not null and u <> '' and u !~* '^https?://[^/?#[:space:][:cntrl:]<>"''`\\]+[^[:space:][:cntrl:]<>"''`\\]*$'))::text
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
