# Ofis içeriğinin isteğe bağlı İngilizcesi — `supabase/pending/20270617000001_content_translations.sql` (CT)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/content-translations.test.mjs` (CT-01…) ile sınanır.

**Ne ekler:** İngilizcesi açık ofis sitesinde ilan, yazı, kurumsal sayfa (Hakkımızda, Hizmetler) ve bölge için ofisin yazdığı
İngilizce metni tutan `content_translations` tablosu. Otomatik çeviri yoktur. Menü, ana sayfa ve alt bilgi metinlerinin İngilizcesi
site ayarlarındadır; bu tabloya bağlı değildir.

| Konu | Kural |
|---|---|
| Satır | İçerik başına bir tane. Satır varsa çeviri tamdır (başlık ve metin zorunlu); İngilizce sayfa ancak o zaman dizine açılır |
| Okuma | İçeriğin kendisini görebilen çevirisini de görür (yayında olmayan ilanın çevirisi dışarıdan okunamaz) |
| Yazma | İçeriği düzenleme yetkisi: ilan `properties.update`, ötekiler `content.manage`. Ofis istemciden alınmaz, içerikten bulunur |
| Yasal sayfalar | KVKK, gizlilik, çerez, kullanım koşulları: çevirisi kaydedilmez |
| Kısıtlı abonelik | İlan düzenlemesi kapalıysa ilanın çevirisi de kapalıdır (`subscription_entitlements` kuruluysa) |
| Silme | İçerik ya da ofis silinince çevirisi de silinir |
| Mevcut veri | **Değişmez**; mevcut tablo, politika ve yetkilere dokunulmaz |
| Kod sırası | Serbest: tablo yokken site ve panel bugünkü gibi çalışır |
| Bağımlılık | Yok |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–4 TAMAM; 5, `02` ile aynı).

**Geri alma:** `05` kayıtlı çeviri varsa durur. Çevirilerden vazgeçilecekse önce `02` çıktısı saklanır, sonra tablo bilerek
boşaltılır ve `05` yeniden denenir. İngilizce sayfalar Türkçe metinle açık kalır; siteyi tek dile döndürmek için
Site yönetimi › Üst bölüm › "İngilizce siteyi aç" kapatılıp yayınlanır.

**Bilinen sınırlar:** çeviri değişikliği denetim kaydına yazılmaz (yazan kişi ve zaman satırda durur). Kopyalanan ilanın çevirisi
kopyalanmaz. Site içi arama Türkçe metinde arar.
