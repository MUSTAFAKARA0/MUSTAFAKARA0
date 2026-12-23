-- =============================================================================
-- Liste ve toplam indeksleri (supabase/pending/20270614000009_list_indexes.sql, LX) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · sakin saat.
-- Altı indeks eklenir; veri DEĞİŞMEZ. Kurulum bitene kadar üç tablonun YAZMALARI bekler (okuma sürer): README "Yazma kilidi".
-- lock_timeout 3 sn, ifade başına en çok 30 sn; aşılırsa hiçbir şey değişmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
-- Üç kilit baştan ve fotoğraf silmenin sırasıyla (önce media_assets, sonra properties) alınır: sıra ters olursa karşılıklı kilitlenme (40P01) olur
lock table public.media_assets, public.properties, public.audit_logs in share mode;

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'properties' and column_name in ('organization_id', 'updated_at', 'published_at', 'price', 'id', 'deleted_at')) or (table_name = 'media_assets' and column_name in ('organization_id', 'byte_size', 'variants_byte_size')) or (table_name = 'audit_logs' and column_name in ('created_at', 'id')))) <> 11 then
    raise exception 'DUR: ön koşul eksik — indekslenecek sütunlardan biri bulunamadı';
  end if;
end
$koruma$;

-- ---- 20270614000009_list_indexes ------------------------------------------------
-- Ofis sitesi ve panel ilan listeleri: LIMIT sıradan karşılanır, ofisin bütün ilanları hazırlanıp sıralanmaz
create index if not exists properties_org_updated_idx on public.properties (organization_id, updated_at desc, id) where deleted_at is null;
create index if not exists properties_org_published_idx on public.properties (organization_id, published_at desc nulls last, id) where deleted_at is null;
create index if not exists properties_org_price_idx on public.properties (organization_id, price, id) where deleted_at is null;
create index if not exists properties_org_price_desc_idx on public.properties (organization_id, price desc nulls last, id) where deleted_at is null;

-- Depolama toplamı (org_usage, platform_organizations, kota denetimi): yalnız indeks okunur
create index if not exists media_assets_org_bytes_idx on public.media_assets (organization_id) include (byte_size, variants_byte_size);

-- KARAYS konsolu › Kayıtlar: ofis süzgeci olmadan en yeni kayıtlar
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc, id desc);
-- ---- gövde sonu

do $kontrol$
begin
  if exists (
    select 1 from (values
  (1, 'properties_org_updated_idx', 'CREATE INDEX properties_org_updated_idx ON public.properties USING btree (organization_id, updated_at DESC, id) WHERE (deleted_at IS NULL)'),
  (2, 'properties_org_published_idx', 'CREATE INDEX properties_org_published_idx ON public.properties USING btree (organization_id, published_at DESC NULLS LAST, id) WHERE (deleted_at IS NULL)'),
  (3, 'properties_org_price_idx', 'CREATE INDEX properties_org_price_idx ON public.properties USING btree (organization_id, price, id) WHERE (deleted_at IS NULL)'),
  (4, 'properties_org_price_desc_idx', 'CREATE INDEX properties_org_price_desc_idx ON public.properties USING btree (organization_id, price DESC NULLS LAST, id) WHERE (deleted_at IS NULL)'),
  (5, 'media_assets_org_bytes_idx', 'CREATE INDEX media_assets_org_bytes_idx ON public.media_assets USING btree (organization_id) INCLUDE (byte_size, variants_byte_size)'),
  (6, 'audit_logs_created_idx', 'CREATE INDEX audit_logs_created_idx ON public.audit_logs USING btree (created_at DESC, id DESC)')
    ) b(no, ad, tanim)
    left join pg_index i on i.indexrelid = to_regclass('public.' || b.ad)
     where i.indexrelid is null or not i.indisvalid or pg_get_indexdef(i.indexrelid) <> b.tanim) then
    raise exception 'KONTROL: indekslerden biri yok, geçersiz ya da tanımı farklı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select indexrelname as indeks, pg_size_pretty(pg_relation_size(indexrelid)) as boy
  from pg_stat_user_indexes where schemaname = 'public' and indexrelname in ('properties_org_updated_idx', 'properties_org_published_idx', 'properties_org_price_idx', 'properties_org_price_desc_idx', 'media_assets_org_bytes_idx', 'audit_logs_created_idx') order by 1;
