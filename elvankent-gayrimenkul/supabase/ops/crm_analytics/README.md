# CRM analitik (P2-E, AN)

Kaynak: `supabase/pending/20270115000002_crm_analytics.sql`. Sahip onayı: P2-E planı sürüm 3. **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: activity_integrity (AI).

## Ne değişir

- Yalnız OKUMA fonksiyonları: `crm_analytics` (Satış; Profesyonel + Kurumsal) ve `crm_analytics_agents` (Ekip; Kurumsal, sahip / yönetici). Çağıranın yetkisiyle (RLS) çalışır.
- **Yeni tablo yok, mevcut veri değişmez, paket matrisi satırları değişmez.** (Uygulama türü kodda: `catalog.ts`.)

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem, kendi kontrolü | talep_sayisi = 02 |
| 3 (telefon) | `03_parca_1…3.sql` | Aynı gövde, sırayla | Son parça sonunda talep_sayisi = 02 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–2 **TAMAM**, 3–4 = 02 |
| — | `05_rollback.sql` | Fonksiyonları kaldırır | Veri ve etkinlik güvenliği yerinde kalır |

## Kilit ve performans etkisi

Fonksiyon oluşturma tablo kilidi almaz. İndeks eklenmez (mevcut indeksler kullanılır; yerel 100 bin talep ölçümü raporda). Fonksiyonlar yalnız sayfa açıldığında çalışır.
