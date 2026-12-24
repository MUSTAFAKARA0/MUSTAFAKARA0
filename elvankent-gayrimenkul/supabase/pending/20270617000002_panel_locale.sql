-- =============================================================================
-- Panel dili: kişinin seçimi hesabında saklanır (PD)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/panel_locale/ runbook'u (01–05) ile yapılır.
--
-- Önce: panel dili yalnız tarayıcı çerezindedir (src/platform/auth/panel-dili.ts); kişi her cihazda yeniden seçer.
-- Şimdi: seçim profiles.panel_locale sütununa da yazılır, girişte öteki cihaza taşınır.
--
-- Değişmeyenler: mevcut satırlar (yeni sütun boş gelir), politikalar, fonksiyonlar, öteki sütunların yetkileri. Okuma mevcut
--   kuralla aynıdır: kişi kendi profilini, ekip arkadaşları birbirinin profilini okur (dil tercihi gizli bilgi değildir).
-- Sıra serbest: sütun yokken uygulama çerezle, sütun varken kod eskiyse bugünkü gibi çalışır.
-- Testler: tests/security/panel-locale.test.mjs (PD-01…), tests/unit/i18n-panel.test.mjs.
--
-- GERİ DÖNÜŞ: sütun kalkar, kayıtlı seçimler silinir (supabase/ops/panel_locale/05_rollback.sql; önce 02 çıktısı saklanır):
--   alter table public.profiles drop column if exists panel_locale;
-- =============================================================================

alter table public.profiles
  add column if not exists panel_locale text
    constraint profiles_panel_locale check (panel_locale in ('tr', 'en'));

comment on column public.profiles.panel_locale is
  'Kişinin panel dili (tr, en). Boş = seçim yapılmadı, panel Türkçedir. Ofis sitesinin dilinden bağımsızdır.';

-- Kişi yalnız KENDİ satırını günceller (profiles_update_self); sütun yetkisi full_name ve phone ile aynı biçimdedir
grant update (panel_locale) on public.profiles to authenticated;

notify pgrst, 'reload schema';
