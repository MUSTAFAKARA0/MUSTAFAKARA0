# Yeni yazılımcı: ilk gün

Bu sayfa nereden başlanacağını söyler. Ayrıntı bağlantılardadır; hepsini ilk gün okumanız gerekmez.

## Okuma sırası (yaklaşık yarım gün)

1. [README.md](../README.md): ürün, komutlar.
2. [SETUP.md](../SETUP.md) › D: `npm run yerel:kur` ile çalışan bir kopya. Kurulum sürerken okumaya devam edin.
3. [ARCHITECTURE.md](../ARCHITECTURE.md) › 2, 3, 4: çok kiracılı yapı, yetki, klasörler.
4. [MIMARI_KATMANLAR.md](./MIMARI_KATMANLAR.md) › "Bu özellik nereye ait?": yeni kodun yeri.
5. [VERITABANI_YAYIN_SURECI.md](./VERITABANI_YAYIN_SURECI.md): ilk bölüm ve "Tek parça şema dökümü".
6. [TESTLER.md](./TESTLER.md) › Özet.

Gerektiğinde: [MODULLER.md](./MODULLER.md) (CRM), [WEB_SITESI_YONETIMI.md](./WEB_SITESI_YONETIMI.md) (ofis siteleri), [OPERATIONS.md](./OPERATIONS.md) (işletim), [operations/incident-response.md](./operations/incident-response.md) (sorun çıkınca).

## Beş tuzak

1. **Next.js 16 bildiğinizden farklı.** Dosya adları ve arayüzler değişti (ör. `middleware.ts` yerine `src/proxy.ts`). Kod yazmadan önce `node_modules/next/dist/docs/` içindeki ilgili sayfaya bakın.
2. **Üretim dalına birleştirmek siteyi yayınlar, veritabanını değiştirmez.** Yeni kod, ek paket veritabanında yokken de çalışmalıdır; örnek: `src/modules/crm/match.ts` içindeki `LEGACY` denetimi.
3. **Veritabanı dosyasının numarası bugünün tarihi değildir.** Yeni numara `supabase/pending/` içindeki **son dosyadan büyük** olur; yoksa dosya sıranın ortasına düşer. Bir işlevin geçerli hâli `supabase/schema/bugunku_sema.sql` içinde aranır.
4. **`createServiceClient()` satır güvenliğini (RLS) atlar.** Panelde `createSessionClient()` kullanın. Servis istemcisi gerekiyorsa önce `requirePermission(…)` çağırın ve sorguya ofis kimliği (`organization_id`) koşulunu kendiniz yazın.
5. **Eski derleme yanlış sonuç verir.** Kod ya da veritabanı değiştiyse tarayıcı testlerinden önce yeniden derleyin (`npm run yerel:durdur`, `npm run yerel:kur`). İlk koşudan önce bir kez `npx playwright install chromium` gerekir. Testler yalnız yerel veritabanında çalışır; canlı bağlantı bilgisini `.env.local` içine yazmayın.

## İlk örnek iş: bir boş ekran yazısını değiştirmek

Küçük, zararsız ve bütün yolu gösterir.

1. Dal açın. `src/components/common/empty-state-copy.ts` içinde `favorites` açıklamasını (`description`) değiştirin. Başlığı seçerseniz onu sınayan testleri de değiştirmeniz gerekir (ES-03 ve `tests/e2e/visitor.spec.ts`).
2. Kuralları okuyun: aynı dosyanın başındaki açıklama ve `tests/unit/empty-state-variants.test.mjs`.
3. Bakın: `npm run dev`, sonra `http://localhost:3000/favoriler`.
4. Denetleyin: `npm run typecheck`, `npm run lint`, `npm run test:unit`.
5. Pull request açın. `ci-gate` yeşil olmadan birleştirilmez. Bu bir alıştırmaysa kapatın.

İkinci iş için iyi bir aday: var olan bir ekrana, var olan bir alanı eklemek. Veritabanı değişikliğini ilk iş olarak seçmeyin.
