-- =============================================================================
-- Bayrak yalnız sunucuda (G-SEC-11 C-1, PF) — 5/5 GERİ DÖNÜŞ (20270614000003_password_flag_server_only.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Oturum kullanıcısının (authenticated) yürütme yetkisini
-- geri verir; önceki durum 20260926000007'deki açık yetkidir (canlı şema denetimindeki yetki özeti: authenticated +
-- service_role). service_role yetkisi kalır (önceden de vardı). Veri değişmez; veri durağı gerekmez.
-- DİKKAT: geri dönüşten sonra C-1 açığı yeniden açılır (bayraklı kullanıcı şifre değiştirmeden bayrağı kaldırabilir).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

grant execute on function public.clear_password_change_required() to authenticated;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if not (has_function_privilege('authenticated', 'public.clear_password_change_required()', 'execute')
          and has_function_privilege('service_role', 'public.clear_password_change_required()', 'execute')) then
    raise exception 'KONTROL: geri dönüş sonrası authenticated ya da service_role çağıramıyor; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
