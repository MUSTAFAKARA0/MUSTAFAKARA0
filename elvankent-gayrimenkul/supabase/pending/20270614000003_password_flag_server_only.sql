-- =============================================================================
-- G-SEC-11 (C-1) · "Şifre değişikliği bekliyor" bayrağı yalnız sunucuda temizlenir (PF)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/password_flag/ runbook'u (01–05) ile yapılır.
--
-- Önce: clear_password_change_required() (20260926000007) oturum açmış kullanıcıya (authenticated) açıktı. Bayraklı kullanıcı
--   (üye sıfırlama bağlantısıyla giren kişi) şifresini DEĞİŞTİRMEDEN veri API'sinden bu fonksiyonu çağırıp bayrağı
--   kaldırabiliyor ve panelin tamamına geçebiliyordu (POST /rest/v1/rpc/clear_password_change_required → 204).
--   Zorunlu şifre belirleme tek istekle atlanıyordu.
-- Şimdi: fonksiyonu oturum kullanıcısı (authenticated), ziyaretçi (anon) ve PUBLIC çağıramaz (42501). Uygulama
--   (src/app/actions/auth.ts → updatePassword) bayrağı, aynı istekte şifre değişikliği kimlik sunucusunda başarılı olduktan
--   SONRA sunucu anahtarıyla (service_role) temizler. Davet kabulü zaten service_role ile temizliyordu. Sütunu oturum
--   kullanıcısı zaten doğrudan güncelleyemez (profiles'ta yalnız full_name, phone için UPDATE yetkisi vardır).
--
-- Değişmeyenler: fonksiyon gövdesi, tablolar, RLS politikaları, başka fonksiyonların yetkileri, veri.
--
-- Uygulama sırası: ÖNCE bu düzeltmeyi içeren uygulama sürümü (service_role ile temizler), SONRA bu dosya. Ters sırada
--   şifresini yeni değiştiren kullanıcı "durum kaldırılamadı" iletisini görür (M-2) ve Hesabım'da kalır; uygulama
--   güncellenince Hesabım'dan şifreyi yeniden kaydetmek yeter.
-- Testler: tests/security/password-flag-server-only.test.mjs (PFS-01…), tests/unit/password-change-gate.test.mjs (PCG-06).
--
-- GERİ DÖNÜŞ: oturum kullanıcısının yürütme yetkisi önceki duruma döner (supabase/ops/password_flag/05_rollback.sql):
--   grant execute on function public.clear_password_change_required() to authenticated;
-- =============================================================================

revoke execute on function public.clear_password_change_required() from public, anon, authenticated;
grant execute on function public.clear_password_change_required() to service_role;
notify pgrst, 'reload schema';
