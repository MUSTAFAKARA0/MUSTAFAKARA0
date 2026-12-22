-- =============================================================================
-- Fiyat düşüşü kuralı (supabase/pending/20270614000006_price_drop_rule.sql, PD) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Geri dönüş (05) sonrası çıktı birebir aynı olmalı. Yalnız sayı yazar; ilan başlığı, adres, kişi yazmaz.
-- =============================================================================
with
dusus as (
  select p.id, p.currency, p.status, p.published_at, p.price_dropped_at,
         -- Düşüş anındaki durum: denetim kaydında ondan önceki son durum değişikliği (kayıt yoksa boş = bilinmiyor)
         (select a.metadata->>'to' from public.audit_logs a
           where a.target_type = 'property' and a.target_id = p.id::text and a.action = 'property.status_changed'
             and a.created_at <= p.price_dropped_at
           order by a.created_at desc, a.id desc limit 1) as durum_o_an
    from public.properties p
   where p.price_dropped_at is not null and p.price_previous is not null and p.deleted_at is null
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when to_regprocedure('public.karay_schema_version()') is null or (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) < '20261018000001'
              then 'DUR: şema sürümü eski' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end
  union all
  select 3, 'properties_before_write gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()'))
              when 'bbb3199c1fa99a54aa10980485dcc616' then 'TAMAM (20260926000003 tanımı)'
              when '5901e4e2b6feded3e3679153cafdb8ec' then 'BİLGİ: PD zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım' end
  union all
  select 4, 'audit_changed_fields gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)'))
              when '0130b41d5b602954f6d0e205c74e161c' then 'TAMAM (20260926000006 tanımı)'
              when '9245575150c169ce99b81ec919c815a0' then 'BİLGİ: PD zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım' end
  union all
  select 5, 'Yeni sütun ve tablo (uygulama öncesi false)', (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'price_previous_currency') and to_regclass('public.property_public_prices') is not null)::text, 'BİLGİ'
  union all
  select 6, 'Düşüş kaydı olan ilan (çöp kutusu hariç)', (select count(*) from dusus)::text, 'BİLGİ'
  union all
  select 7, 'KESİN hatalı: düşüş ilk yayından önce (ya da hiç yayınlanmamış)',
         (select count(*) from dusus where published_at is null or price_dropped_at <= published_at)::text, 'BİLGİ: uygulama göstermez'
  union all
  select 8, 'Hatalı görünüyor: ilk yayından sonra, ama denetim kaydına göre ilan o an yayında değildi',
         (select count(*) from dusus where price_dropped_at > published_at and durum_o_an <> 'published')::text, 'BİLGİ: elle bakılır'
  union all
  select 9, 'AYIRT EDİLEMEZ: dövizli ilan (önceki fiyatın para birimi saklanmamış)',
         (select count(*) from dusus where price_dropped_at > published_at and currency <> 'TRY')::text, 'BİLGİ: uygulama göstermez'
  union all
  select 10, 'Bugün sitede "Fiyat düştü" gösterilebilen ₺ ilan (yayında, son 30 gün)',
         (select count(*) from dusus where status = 'published' and currency = 'TRY' and price_dropped_at > published_at
             and price_dropped_at >= now() - interval '30 days')::text, 'BİLGİ'
  union all
  select 11, 'Son 1 saatte fiyatı değişen yayındaki ilan (0 olana dek beklemek iyi olur)',
         (select count(distinct p.id) from public.properties p join public.property_price_history h on h.property_id = p.id
           where p.status = 'published' and p.deleted_at is null and h.old_price is not null and h.changed_at > now() - interval '1 hour')::text,
         'BİLGİ: o an yarım yazılmış fiyat 30 gün karşılaştırmaya girer (indirimi gizler)'
) kontroller
order by sira;
