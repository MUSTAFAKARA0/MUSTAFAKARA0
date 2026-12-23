# Sunumdan gelen randevu isteğinin ataması — `supabase/pending/20270614000008_presentation_request_assign.sql` (SR)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/presentation-request-assign.test.mjs` (SR-01…) ile sınanır.

**Sorun:** Akıllı Sunum'dan randevu isteyen ziyaretçinin talebi "Atanmadı" açılıyordu. Danışmana bildirim gidiyor, ama danışman yalnız
kendine atanan talepleri gördüğü için talebi açamıyordu. Sahip ve yönetici görüyordu; kayıp yoktu.

| Konu | Kural |
|---|---|
| Kime atanır | Bildirimin gittiği kişiye: sunum müşterisinin etkin danışmanı, yoksa sunumu oluşturan etkin üye |
| Atanmaz | Talep zaten birine atanmışsa · uygun kişi yoksa · kişinin rolü talep işleyemiyorsa (`leads.update`) |
| Yetki genişlemez | "Yalnız kendi kayıtları" kapsamında, talep danışmanın göremediği **mevcut** bir müşteriye bağlanmışsa atama yapılmaz ve bugünkü gibi sahibe kalır. Danışmanın gördüğü müşteri (kendi müşterisi, ortak havuz, açık talebi ya da randevusu onda olan) ve bu istekle açılan yeni kart uygundur. Aynı kural yedek kişi (sunumu oluşturan) için de geçerlidir |
| Randevu kaydı | Talep üzerinden zaten görünür; ayrıca atanmaz |
| Bildirim | Tek: "Sunumdan randevu isteği". Atama tetikleyicisinin ikinci bildirimi aynı işlemde kaldırılır |
| Tek işlem | Müşteri, talep, randevu, istek, olay, atama ve bildirim birlikte yazılır ya da hiçbiri yazılmaz |
| Eski talepler | **Değişmez.** `01`in 5. satırı kaç talebin sahipsiz olduğunu gösterir; sahip panelden atar |
| Kod sırası | Serbest: uygulama kodu değişmez |
| Bağımlılık | `presentations` (ve onun ön koşulları) |
| Geri alma | `05_rollback.sql` fonksiyonu önceki tanımına döndürür; yapılmış atamalar kalır |

**Bilinen sınırlar**
- Atama yapılmayan durumda danışmana bildirim yine gider (bugünkü davranış); talebi sahip açar ve atar.
- Randevu satırının kendi "sorumlu" alanı boş kalır: danışman onu görür, ama takvimin "danışman: ben" süzgeci ve sabah özeti saymaz.

**`presentations` runbook'u ile ilişki:** SR uygulandıktan sonra `presentations/04` 4. satırda HATA verir (eski gövde özetini bekler);
beklenen durumdur. `presentations/03` yeniden çalıştırılırsa SR geri alınmış olur: ardından bu runbook'un `03`'ü yeniden uygulanır.

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–2 TAMAM; 3–5 `02` ile aynı).
