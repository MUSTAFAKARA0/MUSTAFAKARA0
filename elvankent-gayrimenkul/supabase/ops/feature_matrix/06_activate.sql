-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi — 6 AÇMA (isteğe bağlı; SAHİP ONAYIYLA)
--
-- Ne yapar (tek işlem): plans tablosunun eski sütunlarını onaylı matrisle eşitler (Başlangıç: CRM ve özel alan adı; Profesyonel:
-- özel alan adı) ve enforce_feature_matrix bayrağını açar. P1-C korumasının "CRM'li paket" hesabı (org_entitlement_core) ve
-- ziyaretçi sitesindeki randevu formu bu sütunları okur; matrisle aynı kalmaları gerekir. Bu adım HAK GENİŞLETİR (sahip kararı):
-- bütün Başlangıç ofisleri temel CRM ve özel alan adı, Profesyonel ofisler özel alan adı alır. Hiçbir ofisin hakkı azalmaz.
-- Geri: 07_deactivate.sql (02'de kaydedilen değerlere döner).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 06_activate.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.plan_features') is null or to_regprocedure('public.org_feature_set_core(uuid)') is null then
    raise exception 'DUR: önce 03_apply.sql';
  end if;
  -- İlk tohum 46 satırdır (8 / 18 / 20); sonraki paketler (sabah özeti, Talep Radar) satır ekler, hiçbiri çıkarmaz
  if (select count(*) from public.plan_features where plan_id = 'baslangic') < 8
     or (select count(*) from public.plan_features where plan_id = 'profesyonel') < 18
     or (select count(*) from public.plan_features where plan_id = 'kurumsal') < 20
     or (select count(*) from public.plan_features where feature_key = 'domain.custom' and plan_id in ('baslangic', 'profesyonel', 'kurumsal')) <> 3 then
    raise exception 'DUR: matris tohumu eksik (04 satır 4)';
  end if;
  -- Matriste olmayan pakette etkin aboneliği olan kurum matris açılınca boş paket alır (hak azalır): önce paketi tanımlayın
  if exists (select 1 from public.subscriptions s where s.status in ('trialing', 'active', 'past_due') and s.plan_id not in ('baslangic', 'profesyonel', 'kurumsal')) then
    raise exception 'DUR: matriste olmayan pakette etkin abonelik var (01 satır 10)';
  end if;
  -- Eski sütunlar FM öncesi değerlerde olmalı (07 bu değerlere döner); farklıysa elle karar gerekir (02 kaydı)
  if not exists (select 1 from public.plans where id = 'baslangic' and not crm_enabled and not custom_domain_enabled)
     or not exists (select 1 from public.plans where id = 'profesyonel' and not custom_domain_enabled) then
    raise exception 'DUR: plans eski sütunları beklenen FM öncesi değerlerde değil (02 kaydıyla karşılaştırın)';
  end if;
end
$koruma$;

update public.plans set crm_enabled = true, custom_domain_enabled = true where id = 'baslangic';
update public.plans set custom_domain_enabled = true where id = 'profesyonel';
update public.platform_settings set enforce_feature_matrix = true where id;

commit;

-- Sonuç: her kurumun matristeki özellik sayısı ve paketi (kimlik/ad değil, kısa ad)
select o.slug as kurum,
       (select s.plan_id from public.subscriptions s where s.organization_id = o.id and s.status in ('trialing', 'active', 'past_due') order by s.started_at desc nulls last limit 1) as paket,
       (select count(*) from public.org_feature_set_core(o.id)) as ozellik_sayisi
  from public.organizations o
 order by o.slug;
