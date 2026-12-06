-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi — 7 KAPATMA (06'yı geri alır; acil durumda)
--
-- Bayrağı kapatır ve plans eski sütunlarını FM öncesi değerlere döndürür (Başlangıç: CRM yok, özel alan adı yok;
-- Profesyonel: özel alan adı yok). 02'deki kayıtla karşılaştırın; farklıysa 02'deki değerleri esas alın. Veri silinmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 07_deactivate.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  -- Yalnız 06'nın bıraktığı değerler geri alınır; sütunlar başka biçimde değiştirildiyse elle karar (02 kaydı)
  if not exists (select 1 from public.plans where id = 'baslangic' and crm_enabled and custom_domain_enabled)
     or not exists (select 1 from public.plans where id = 'profesyonel' and custom_domain_enabled) then
    raise exception 'DUR: plans sütunları 06 sonrası değerlerde değil — yalnız bayrağı kapatmak için: update public.platform_settings set enforce_feature_matrix = false where id;';
  end if;
end
$koruma$;

update public.platform_settings set enforce_feature_matrix = false where id;
update public.plans set crm_enabled = false, custom_domain_enabled = false where id = 'baslangic';
update public.plans set custom_domain_enabled = false where id = 'profesyonel';

commit;

select 'enforce_feature_matrix' as alan,
       coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select enforce_feature_matrix::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'satır yok') as deger;
