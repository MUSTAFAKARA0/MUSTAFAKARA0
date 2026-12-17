-- =============================================================================
-- Ekip daveti: üyelik yalnız davetlinin kabulüyle oluşur (supabase/pending/20270405000001_member_invites.sql, MI) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktıyı saklayın: 04 son kontrol ve olası geri dönüş bu değerlerle karşılaştırılır.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET davet tablosu / kabul fonksiyonu var mı' as ad, (to_regclass('public.organization_member_invites') is not null or to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)') is not null)::text as deger
  union all
  select 2, 'KAYDET üyelik (toplam / aktif) / hesap / sahip daveti sayısı', (select count(*) from public.organization_members)::text || ' / ' || (select count(*) from public.organization_members where status = 'active')::text || ' / ' || (select count(*) from auth.users)::text || ' / ' || (select count(*) from public.organization_invitations)::text
  union all
  select 3, 'KAYDET organization_members tetikleyici sayısı', (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_members') and not t.tgisinternal)::text
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
