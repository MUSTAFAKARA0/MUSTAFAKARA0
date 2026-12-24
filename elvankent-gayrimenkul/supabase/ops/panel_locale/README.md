# Panel dili kişinin hesabında — `supabase/pending/20270617000002_panel_locale.sql` (PD)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/panel-locale.test.mjs` (PD-01…) ile sınanır.

**Ne ekler:** `profiles.panel_locale` sütunu (`tr`, `en`; boş = seçim yapılmadı). Kişinin panel dili girişte öteki cihazlarına da
taşınır. Sütun yokken seçim yalnız o tarayıcının çerezindedir; bu geçiş panelin İngilizcesini **açmaz** (onu `PANEL_DIL` ortam
değişkeni açar).

| Konu | Kural |
|---|---|
| Yazma | Kişi yalnız kendi satırını değiştirir (mevcut `profiles_update_self`); yeni sütun yetkisi yalnız `panel_locale` içindir |
| Okuma | Profille aynı: kişinin kendisi ve ekip arkadaşları. Anonim okuyamaz |
| Mevcut veri | **Değişmez**; sütun boş gelir, herkes Türkçede kalır |
| Ofis sitesi | Etkilenmez: sitenin dili adresten gelir |
| E-postalar | `PANEL_DIL` açıkken talep, şifre, davet ve sabah özeti e-postaları alıcının buradaki kaydına göre gider; kayıt ya da sütun yoksa Türkçe |
| Kod sırası | Serbest: sütun yokken de, eski kod sürümünde de panel bugünkü gibi çalışır |
| Bağımlılık | Yok |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–3 TAMAM; 4, `02` ile aynı).

**Geri alma:** `02` çıktısı saklanır, `05` çalıştırılır. Kayıtlı seçimler silinir; tarayıcı çerezindeki seçimler çalışmaya devam eder.

**Bilinen sınır:** seçim öteki cihaza bir sonraki girişte geçer (açık oturumda değişmez).
