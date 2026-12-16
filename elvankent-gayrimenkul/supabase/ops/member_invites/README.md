# Ekip daveti: üyelik yalnız davetlinin kabulüyle oluşur (MI)

`supabase/pending/20270405000001_member_invites.sql` — bulgu G-4 (16.12.2026).

"Yeni kullanıcı" işlemi e-posta için hemen hesap açıp üyeliği o anda yazıyordu; hesap zaten varsa yanıt değişiyor, yönetici
bir e-postanın KARAYS'ta hesabı olup olmadığını öğrenebiliyor, boştaki hesap kişinin onayı olmadan ofise ekleniyordu.
Bu değişiklikle:

- **Üye ekleme = davet.** Her e-posta için aynı iş yapılır: `organization_member_invites` tablosuna bir satır ve bir
  e-posta. Hesap tablosuna bakılmaz, hesap açılmaz, üyelik yazılmaz; yanıt hesabın varlığına göre değişmez.
- **Üyelik kabulle oluşur.** Davetli, e-postasındaki tek kullanımlık bağlantıda "Daveti kabul et" dediğinde
  `member_invite_accept` üyeliği yazar. Hesabı olmayan şifresini belirler; hesabı olan mevcut şifresiyle kimliğini
  kanıtlar. Başka ofise bağlı hesap eski kuralla reddedilir (bunu yalnız davetli görür). Davetli daveti reddedebilir.
- **Süre ve tek kullanım.** 72 saat (`invitation_ttl`); kabul / ret / iptal / süre dolumu sonrası bağlantı çalışmaz.
  Daveti açan kişi yetkisini kaybederse davet geçersiz olur; yetkili biri yeniden gönderince yeni bağlantı üretilir.
- **Koltuk.** Süresi dolmamış bekleyen davet bir koltuk ayırır (hesap var / yok ayrımı yok); iptal ve ret koltuğu
  boşaltır. Kural her üyelik yolunda geçerlidir (`zy_organization_members_seat_guard`): bekleyen davet varken sistem
  yoluyla üye eklemek ya da devre dışı üyeyi etkinleştirmek de "aktif üye + bekleyen davet" toplamını plan sınırının
  üzerine çıkaramaz. Sayım ofisin koltuk kilidi altında yapılır (eşzamanlı davetler sınırı aşamaz).
- **İki adımlı doğrulama.** Doğrulanmış etkeni olan mevcut hesap, daveti ancak doğrulama kodunu da girerek kabul eder;
  veritabanı `p_aal2` olmadan `mfa_required` döner.
- **Gönderim sınırları (veritabanında).** Ofis başına saatte 20; aynı ofisten aynı alıcıya 24 saatte 3; bir alıcıya
  24 saatte en çok 5 farklı ofisten; işlemi yapanın IP'si başına saatte 10 (`organization_member_invite_sends`).
  Alıcı, adresin yalın hâliyle sayılır ("+etiket" atılır, Gmail'de nokta yok sayılır). Hangi sınırın aşıldığı söylenmez.
- **Kayıt.** Ofis + e-posta başına tek bekleyen davet; kabul / ret denemeleri
  IP başına 10 dakikada 10 başarısız denemeyle sınırlı. Denetim kayıtları: `member_invite.sent / revoked / accepted /
  declined`. Token veritabanında yalnız SHA-256 özetiyle durur; hiçbir istemci okuyamaz, kayda girmez.
- **Doğrudan ekleme kapalı.** Oturum açmış kullanıcı `organization_members` satırını veri API'siyle ekleyemez
  (`member_invite_required`). Rol / durum değişikliği ve ekipten çıkarma eski kurallarla sürer.

**Değişmeyenler:** mevcut üyelikler ve hesaplar; sahip daveti (`organization_invitations`) ve hesabını henüz
etkinleştirmemiş mevcut üyeler için "Daveti tekrar gönder"; sahip / yönetici kuralları, başka ofis kuralı, abonelik
kuralı; ofis açılışı (sistem yolu) ve KARAYS süper yöneticisi.

**Yayın sırası:** önce bu betik, 04 TAMAM olduktan sonra uygulama kodu. Arada (eski kod + yeni şema) "Yeni kullanıcı"
işlemi `member_invite_required` ile reddedilir (üyelik oluşmaz; eski kod bu durumda açtığı hesabı siler; eski kodun
"eklenemiyor" yanıtı bu kısa aralıkta sürer). Yeni kod, davet altyapısını doğrulayamadığı her durumda (bu betik
uygulanmamış, şema önbelleği bayat, veritabanına ulaşılamıyor) üye eklemeyi KAPALI başarısızlıkla reddeder; eski üye
ekleme yolu yalnız CI'daki yalıtılmış "eski şema" işinde (`KARAY_LEGACY_SCHEMA_TEST=1`, Vercel dışı) çalışır.
Geri dönüşte sıra terstir: önce kod, sonra 05 (05 sonrası yeni kodla üye eklenemez).

**Bilinen sınırlar:** (0) Alıcı başına sınır bilerek düşüktür: bir ofis aynı kişiye 24 saatte en çok 3 davet e-postası
gönderir; sınır dolunca yönetici ertesi gün yeniden gönderebilir. Bir alıcıya aynı gün beş ayrı ofis gönderdiyse altıncı
ofis "sınıra ulaşıldı" yanıtı alır (bu, başka ofislerin de o kişiyi davet ettiğini dolaylı gösterir; kabul edilen
kalıntı risk). Yalın adres kuralı yalnız "+etiket" ve Gmail noktalarını bilir; kendi alan adında sınırsız takma ad
kullanan alıcıya ofis sınırı (saatte 20) uygulanır. (0b) Bekleyen davet, kabul edilemeyecek olsa da (daveti açan
yetkisini kaybetti, davetli başka ofise bağlı) süresi dolana ya da iptal edilene kadar koltuk ayırır; listede görünür.
(0c) Gönderim kaydı ve başarısız deneme kayıtları için saklama süresi işi yoktur (tablo büyür; ayrı bakım işi). (1) E-posta gönderimi yapılandırılmamış ortamda üye davet edilemez (geçici şifre yolu yeni şemada
yoktur). (2) Demo ofis gerçek adrese e-posta göndermez; davet "gönderilemedi" olarak bekler. (3) Kabul ekranı, bağlantının
sahibine hesabının olup olmadığını gösterir (şifre belirle / mevcut şifre); bağlantı yalnız o e-postaya gider.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem (45,7 KB); iki tablo, on üç fonksiyon, iki tetikleyici |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM |
| Geri alma | `05_rollback.sql` | Nesneleri kaldırır; davet satırı varsa durur (üyelikler silinmez) |

Sıra: `tenant_member_guard`, `subscription_entitlements` ve `member_admin_guard` uygulanmış olmalıdır.

Testler: `tests/security/member-invites.test.mjs` (MI-01…15), `tests/e2e/member-invite.spec.ts`.
