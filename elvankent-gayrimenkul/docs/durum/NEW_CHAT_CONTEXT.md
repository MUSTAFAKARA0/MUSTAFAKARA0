# KARAYS · Yeni sohbet başlangıç bağlamı

> **TARİHÎ KAYIT (23.12.2026, `45f53ec`).** Güncel durum: [MASTER_STATUS.md](MASTER_STATUS.md). Aşağısı o günün hâlidir, güncellenmez.
>
> Yeni yazılımcı için: [YENI_YAZILIMCI.md](../YENI_YAZILIMCI.md). Ayrıntı: [MASTER_STATUS.md](MASTER_STATUS.md), [OPEN_ISSUES.md](OPEN_ISSUES.md),
> [DECISIONS.md](DECISIONS.md), [CHANGELOG.md](CHANGELOG.md). Depo herkese açıktır: buraya sır, kişisel veri, canlı durum ayrıntısı yazılmaz.

## KARAYS nedir
Emlak ofisleri için çok kiracılı SaaS: ofis web siteleri, yönetim paneli, CRM (müşteri, talep, satış aşamaları, görev, takvim, analitik,
MATCH eşleştirme, Akıllı Sunum, Talep Radar), abonelik ekranları ve platform konsolu. Yeni özellik dönemi kapalıdır; öncelik doğrulama,
sağlamlaştırma ve belgelemedir. Sahip Türkçe konuşur; yanıtlar kısa ve sade olmalıdır.

## Teknik çerçeve
- Uygulama: `elvankent-gayrimenkul/`. Ana ve production dalı: `claude/elvankent-real-estate-platform-vxq9dj`. **Bu dala birleştirme canlı yayını başlatır.**
- `claude/karays-mission-control-vn8g65` dalına push yapılmaz: canlıya dokunan iş akışlarını tetikleyebilir.
- Next.js 16, React 19, TypeScript, Supabase / PostgreSQL 17, Vercel, GitHub Actions, Playwright.
- Veritabanı değişikliği: `supabase/pending` + `supabase/ops/<modül>/`. Sıra: taze yedek → 01, 02 (salt okunur) → sahip onayı → 03 → 04.
- CI: `changes`, `quality`, `database (1/2)`, `database (2/2)`, `database-legacy-schema`, `ci-gate`. Tam tur yaklaşık 45 dakika.
- GitHub'a `gh api` (REST) ile erişilir. Kurulum: [SETUP.md](../../SETUP.md). Testler: [TESTLER.md](../TESTLER.md).

## Son durum
- #131 (Grup 1), #132 (Grup 2), #141 (Grup 3), #142, #143, #144 (Grup 4), #145 (Grup 5) ve #119 birleşti ve yayında. Test sayıları ve CI: MASTER_STATUS §4.
- Açık PR'lar: #146 (tanıtım videosu, taslak), #111 (taslak), #78 (saklanıyor), #1 (KARAYS ile ilgisiz). Eski tasarım PR'ları #69, #70, #73–#77 ve #79 birleştirilmeden kapatıldı; dalları duruyor.
- Yerelde dolu gösterim ofisi: [DEMO_SETUP.md](../DEMO_SETUP.md).
- PR'lar gruplar hâlinde sınanır: her PR kendi merge commit'iyle tek dala alınır, tam CI koşar, sahip onayıyla "Create a merge commit" ile birleştirilir.

## Açık onay olmadan yapılmaz
- PR birleştirme, canlı yayın, geri alma.
- Canlı veritabanına bağlanma, geçiş uygulama, yedek başlatma, veri silme.
- Vercel, Supabase, GitHub ayarı, sır ya da ortam değişkeni değiştirme; ücretli hizmet.
- Zorla push, geçmişi yeniden yazma; test silme, gevşetme, atlama; gitleaks istisnası.
- `enforce_subscription_limits` bayrağını açmak; sabah özeti gönderimini açmak; gerçek e-posta göndermek.
- `supabase/demo/` dosyalarını canlıda çalıştırmak.
- Denemedeki ofisin paketini değiştirmek (sahip iş bitti diyene kadar; MASTER_STATUS §5).

## Çalışma kuralları
- Önce MASTER_STATUS okunur; iş bitince yalnız değişen satır ve CHANGELOG güncellenir. Görülmemiş sonuç "doğrulandı" yazılmaz.
- Önce hatayı gösteren test, sonra düzeltme. Her PR'ı kodu yazmamış ayrı bir inceleyici denetler.
- Aynı yerel veritabanını aynı anda iki iş kullanmaz.
