-- =============================================================================
-- İlanın videosu ve sanal turu
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/listing_embeds/ betikleriyle alınır. Öteki bekleyen paketlere dayanmaz.
--
-- Adres saklanmaz: yalnız izinli sitenin adı ve içeriğin kimliği durur ("youtube:…"). Kısıt, panel dışından gelen yazmada da
-- başka site ya da ham adres kabul etmez. Var olan ilanda ikisi de boştur. Yetki ve okuma kuralları değişmez.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql; video ya da sanal tur yazılmış ilan varsa DURUR)
--   alter table public.properties drop column if exists video_ref, drop column if exists tour_ref;
-- =============================================================================

alter table public.properties
  add column if not exists video_ref text constraint properties_video_ref_check check (video_ref ~ '^(youtube:[A-Za-z0-9_-]{11}|vimeo:[0-9]{1,12}(:[0-9a-f]{6,20})?)$'),
  add column if not exists tour_ref text constraint properties_tour_ref_check check (tour_ref ~ '^matterport:[A-Za-z0-9]{11}$');
comment on column public.properties.video_ref is 'İlanın videosu: izinli site ve kimlik (youtube:…, vimeo:…). Adres değildir; gömme adresi uygulamada kurulur.';
comment on column public.properties.tour_ref is 'İlanın sanal turu: izinli site ve kimlik (matterport:…). Adres değildir; gömme adresi uygulamada kurulur.';

notify pgrst, 'reload schema';
