-- =============================================================================
-- Liste ve toplam indeksleri (supabase/pending/20270614000009_list_indexes.sql, LX) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1. satır TAMAM olmalı.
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
  select 1 as sira, 'Altı indeks var, geçerli ve tanımı beklenen' as kontrol,
         (select string_agg(ad || ': ' || d, ' · ' order by no) from durum) as deger,
         case when (select count(*) from durum where d = 'var') = 6 then 'TAMAM' else 'HATA: beklenen durum değil (05 ile geri alın ya da inceleyin)' end as durum
  union all
  select 2, 'Satır sayısı: ilan · medya · denetim kaydı (03 veriyi değiştirmez; 02 satır 2 ile karşılaştırın)',
         (select count(*) from public.properties) || ' · ' || (select count(*) from public.media_assets) || ' · ' || (select count(*) from public.audit_logs), 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
