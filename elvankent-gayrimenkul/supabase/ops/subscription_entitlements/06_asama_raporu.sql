-- =============================================================================
-- Abonelik ve paket hakları — 6 (isteğe bağlı) AŞAMA RAPORU: bayrağı AÇMADAN önce her aktif kurumun aşaması
--
-- YALNIZCA OKUR: tek bir SELECT. Kişisel veri yok: kurum adresi (slug), aşama, neden, gün. Bayrak kapalıyken de doğru hesaplar.
-- 'restricted' / 'suspended' satırları bayrak açılınca kısıtlanacak kurumlardır; beklenmeyen satır varsa AÇMAYIN (README).
--   psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 06_asama_raporu.sql
-- =============================================================================
select o.slug as kurum, e.phase as asama, e.reason as neden, e.days_over as gun,
       case e.phase when 'full' then 'tam hak' when 'grace' then 'ek süre (tam hak + uyarı)'
                    when 'restricted' then 'KISITLANACAK: yeni kayıt yok, site açık' when 'suspended' then 'KISITLANACAK: site askıda'
                    else 'bilinmiyor' end as bayrak_acilinca
  from public.organizations o
  cross join lateral public.org_entitlement_core(o.id) e
 where o.status = 'active'
 order by (e.phase = 'full'), e.phase, o.slug;
