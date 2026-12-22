-- =============================================================================
-- Sosyal bağlantı şeması: ofis sitesindeki sosyal medya bağlantıları yalnız http(s) (SU) — M-01
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/social_url_scheme/ betikleriyle alınır. Başka bekleyen dosyaya bağlı değildir.
--
-- Önce: organization_settings'teki instagram_url, facebook_url, x_url, youtube_url, linkedin_url, tiktok_url sütunlarında
-- yalnız uzunluk kısıtı vardı (maps_url'de "^https://" kısıtı var). https zorunluluğu yalnız uygulama formlarındaydı.
-- settings.manage yetkili bir ofis kullanıcısı formu atlayıp site_save_draft (brand) + site_publish fonksiyonlarını veri
-- API'siyle doğrudan çağırarak "javascript:", "data:", "vbscript:" gibi bir değeri kaydedebiliyordu; KARAYS süper
-- yöneticisi ve sistem yolları da tabloya doğrudan yazabiliyordu. Değer ofis sitesinin alt bilgisinde bağlantı (href) ve
-- yapılandırılmış veride (JSON-LD sameAs) kullanılır.
-- Şimdi: bu altı sütuna YENİ ya da DEĞİŞEN değer yalnız http:// veya https:// ile başlayan, ana makinesi olan, boşluk ve
-- denetim karakteri içermeyen bir adres olabilir (boş metin ve NULL serbest). Kural tetikleyicidedir: yayın
-- (site_apply_brand), geri alma, süper yönetici, service_role ve doğrudan veri API'si yolu aynı kurala tabidir.
-- Reddedilen işlem 'social_url_invalid' (23514) ile durur; uygulama bunu kullanıcıya açıklar.
--
-- Neden CHECK (NOT VALID) değil de tetikleyici: NOT VALID kısıt mevcut satırları taramaz ama satır HER güncellendiğinde
-- satırın tamamını yeniden sınar. Canlıda şemasız eski bir değer (ör. V1'den taşınan "instagram.com/ofis") varsa o
-- ofisin ilgisiz her ayar değişikliği (telefon, yetki belgesi no, yayın) reddedilirdi. Tetikleyici yalnız değişen
-- sütunu sınar: mevcut veri BOZULMAZ ve silinmez, ilgisiz güncellemeler sürer. Eski zararlı değer varsa ziyaretçiye
-- yine basılmaz (uygulama: src/lib/safe-url.ts yalnız http(s) adresini bağlantı yapar); 01_preflight bu satırları
-- yalnız SAYAR (içerik yazdırılmaz) — canlıya geçişten önce sahip salt okunur olarak çalıştırır.
--
-- Etki: tablo yapısı ve veri değişmez; bir fonksiyon ve bir tetikleyici eklenir (kısa tablo kilidi).
-- Eski kod ile uyumlu: formlar zaten https ister. Kod sırası serbest. Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ:
--   drop trigger if exists organization_settings_social_url_guard on public.organization_settings;
--   drop function if exists public.organization_settings_social_url_guard();
-- =============================================================================

create or replace function public.organization_settings_social_url_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
  v_new text;
  v_old text;
begin
  foreach k in array array['instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url'] loop
    v_new := to_jsonb(new) ->> k;
    v_old := case when tg_op = 'UPDATE' then to_jsonb(old) ->> k else null end;
    -- Yalnız yeni / değişen değer sınanır; NULL ve boş metin serbest (site boş bağlantıyı göstermez)
    if v_new is not null and v_new <> '' and v_new is distinct from v_old
       and v_new !~* '^https?://[^/?#[:space:][:cntrl:]<>"''`\\]+[^[:space:][:cntrl:]<>"''`\\]*$' then
      raise exception 'social_url_invalid' using errcode = '23514', detail = k,
        hint = 'Sosyal medya bağlantısı http:// ya da https:// ile başlayan geçerli bir adres olmalıdır.';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.organization_settings_social_url_guard() from public, anon, authenticated, service_role;

drop trigger if exists organization_settings_social_url_guard on public.organization_settings;
create trigger organization_settings_social_url_guard
  before insert or update of instagram_url, facebook_url, x_url, youtube_url, linkedin_url, tiktok_url
  on public.organization_settings
  for each row execute function public.organization_settings_social_url_guard();
