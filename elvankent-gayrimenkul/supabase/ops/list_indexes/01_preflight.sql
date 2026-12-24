-- =============================================================================
-- Liste ve toplam indeksleri (supabase/pending/20270614000009_list_indexes.sql, LX) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Kişi verisi yazdırılmaz; yalnız satır SAYILARI.
-- =============================================================================
with beklenen(no, ad, tanim) as (values
  (1, 'properties_org_updated_idx', 'CREATE INDEX properties_org_updated_idx ON public.properties USING btree (organization_id, updated_at DESC, id) WHERE (deleted_at IS NULL)'),
  (2, 'properties_org_published_idx', 'CREATE INDEX properties_org_published_idx ON public.properties USING btree (organization_id, published_at DESC NULLS LAST, id) WHERE (deleted_at IS NULL)'),
  (3, 'properties_org_price_idx', 'CREATE INDEX properties_org_price_idx ON public.properties USING btree (organization_id, price, id) WHERE (deleted_at IS NULL)'),
  (4, 'properties_org_price_desc_idx', 'CREATE INDEX properties_org_price_desc_idx ON public.properties USING btree (organization_id, price DESC NULLS LAST, id) WHERE (deleted_at IS NULL)'),
  (5, 'media_assets_org_bytes_idx', 'CREATE INDEX media_assets_org_bytes_idx ON public.media_assets USING btree (organization_id) INCLUDE (byte_size, variants_byte_size)'),
  (6, 'audit_logs_created_idx', 'CREATE INDEX audit_logs_created_idx ON public.audit_logs USING btree (created_at DESC, id DESC)')
),
durum as (
  select b.no, b.ad, case when i.indexrelid is null then 'yok' when not i.indisvalid then 'geçersiz' when pg_get_indexdef(i.indexrelid) = b.tanim then 'var' else 'farklı tanım' end as d
    from beklenen b
    left join pg_index i on i.indexrelid = to_regclass('public.' || b.ad)
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end >= '20261018000001' and to_regprocedure('public.karay_schema_version()') is not null then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: properties, media_assets ve audit_logs sütunları (11)', (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'properties' and column_name in ('organization_id', 'updated_at', 'published_at', 'price', 'id', 'deleted_at')) or (table_name = 'media_assets' and column_name in ('organization_id', 'byte_size', 'variants_byte_size')) or (table_name = 'audit_logs' and column_name in ('created_at', 'id'))))::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'properties' and column_name in ('organization_id', 'updated_at', 'published_at', 'price', 'id', 'deleted_at')) or (table_name = 'media_assets' and column_name in ('organization_id', 'byte_size', 'variants_byte_size')) or (table_name = 'audit_logs' and column_name in ('created_at', 'id')))) = 11 then 'TAMAM' else 'DUR: indekslenecek sütunlardan biri bulunamadı' end
  union all
  select 4, 'LX indeksleri (6)  [KAYDET]', (select string_agg(ad || ': ' || d, ' · ' order by no) from durum),
         case when exists (select 1 from durum where d in ('farklı tanım', 'geçersiz')) then 'DUR: aynı adda farklı ya da geçersiz indeks var; 03 onu değiştirmez, önce inceleyin'
              when exists (select 1 from durum where d = 'var') then 'BİLGİ: bir kısmı ya da hepsi zaten var; 03 zararsız'
              else 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' end
  union all
  select 5, 'Satır sayısı (yazma bekleme süresi bununla büyür): ilan · medya · denetim kaydı',
         (select count(*) from public.properties) || ' · ' || (select count(*) from public.media_assets) || ' · ' || (select count(*) from public.audit_logs),
         case when (select count(*) from public.properties) > 200000 or (select count(*) from public.media_assets) > 1500000 or (select count(*) from public.audit_logs) > 1500000
              then 'DUR: tablolar bu betik için büyük; README "Tablolar büyükse"' else 'BİLGİ: README "Yazma kilidi" tablosuyla karşılaştırın' end
  union all
  select 6, '1 dakikadan uzun açık işlem',
         (select count(*)::text from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()),
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0
              then 'TAMAM' else 'DUR: uzun işlem tablo kilidini (55P03) bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
