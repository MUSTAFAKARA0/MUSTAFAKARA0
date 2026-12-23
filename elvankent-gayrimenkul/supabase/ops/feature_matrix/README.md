# Merkezi özellik ve paket yetki matrisi runbook'u — `supabase/pending/20261208000001_feature_matrix.sql` (P2-0, FM)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/feature-matrix.test.mjs` (FM-01…), `tests/unit/feature-matrix.test.mjs`.

**Ne yapar:** Bir özelliğin hangi pakette olduğunu tek bir yerde tutar (`plan_features`), ofise özel kazanılmış hakları ayrı
tutar (`org_feature_grants`) ve uygulama, veritabanı korumaları ve ileride platform konsolu için tek karar fonksiyonu verir:
`org_feature_set_core(org)` → özellik kümesi, `org_can(org, özellik, işlem)` → `ok` ya da neden. Bilinmeyen özellik, bilinmeyen
işlem ve etkin aboneliği olmayan kurum hak almaz.

| Kavram | Nerede |
|---|---|
| Paket özellikleri | `plan_features` (bu dosya) |
| Ofise özel / kazanılmış haklar | `org_feature_grants` (bu dosya) + eski `site_configs.feature_overrides` |
| Yayın bayrakları | `release_flags` (bu dosya; kiracıdan bağımsız) |
| Abonelik durumu | `org_entitlement_core()` (P1-C, değişmez) |
| Rol ve izin | `role_permissions`, RLS (değişmez) |
| Kota | `plans.max_*`, tetikleyiciler (değişmez + geri yükleme düzeltmesi) |

**Paket matrisi (sahip kararı):**

| Özellik | Başlangıç | Profesyonel | Kurumsal |
|---|:-:|:-:|:-:|
| Talep, müşteri, temel randevu, standart aşamalar, talep kriterleri, temel istatistik | ✓ | ✓ | ✓ |
| Ziyaretçi etkileşim analitiği (bugünkü hak), özel alan adı | ✓ | ✓ | ✓ |
| Seçki, kanban, özel aşamalar, zaman çizelgesi, görev, gelişmiş takvim, dönüşüm analizi, gelişmiş dışa aktarma, PDF broşür, Match (P3) | — | ✓ | ✓ |
| Danışman performansı, ekip raporu | — | — | ✓ |

| Konu | Durum |
|---|---|
| Bağımlılık | L (subscription_entitlements) ve quota_lock canlıda olmalı (01 DUR verir) |
| Kod sırası | Serbest: uygulama fonksiyon yoksa bugünkü plan sütunlarıyla çalışır |
| Mevcut veri | Değişmez; iki bayrak da **kapalı** gelir (davranış aynı). Tek fark: çöp kutusundan geri yüklenen ilan, ilan kotasını aşamaz |
| Geri alma | `05_rollback.sql` (açıldıysa önce `07_deactivate.sql`; 05 matris açıkken DUR verir) |
| Okuma ve yazma | Paket düşse ya da abonelik bitse de sayfalar ve veri **okunur** (son aboneliğin paketi); yeni kayıt ve düzenleme yalnız **etkin** abonelik paketiyle |

**Sıra:**
1. Taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–8 TAMAM; 8. satır "davranış değişmedi").
2. **Matrisi açma (sahip onayı; hak genişletir):** `06_activate.sql` → 04 tekrar: 1. satır "açık", 4–7 ve 10 TAMAM. Sonuçta her kurumun paketi ve
   özellik sayısı listelenir (Başlangıç 8, Profesyonel 18, Kurumsal 20; sabah özeti ve Talep Radar paketleri de uygulandıysa 8, 20, 22; eski ofis bayrakları ve ofis hakları buna eklenir).
   Elvankent (kurumsal, süresiz aktif) 20 özellikle tam haktır.
3. **Kısıtlıda düzenleme kilidi (ayrı karar):** SQL Editor: `update public.platform_settings set restricted_edit_lock = true where id;`
   Kısıtlı/askıdaki ofiste ilan/müşteri/talep/randevu/seçki (ve seçki kalemi) içeriği düzenlenemez, talebe elle not/görüşme kaydı
   eklenemez. Açık kalanlar: yayından kaldırma, arşiv, silme, talebi kapatma, talebin danışmanını değiştirme, randevu iptali, seçki
   bağlantısı iptali, dışa aktarma ve kişisel veri silme. İç içe güncellemeler de kilitlidir (ör. ilan konumu değişince ilanın kamuya
   açık konumu, öne çıkarma). Sunucu anahtarıyla yapılan sistem işleri (temizlik, sayaç) kilide girmez; panel eylemleri kullanıcı
   oturumuyla yazar. Kapatma: aynı satır `false`.
4. **Acil kapatma:** `07_deactivate.sql` (matris) ya da 3. adımdaki satırı `false` (kilit). Etki anında; veri değişmez.
