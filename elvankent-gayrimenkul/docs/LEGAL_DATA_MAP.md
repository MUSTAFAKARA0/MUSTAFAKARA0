# Kişisel veri haritası (KVKK)

> Bu belge teknik bir envanterdir; **hukuki görüş değildir.** Sitedeki KVKK, gizlilik, çerez ve kullanım koşulları metinleri taslaktır; ofis panelde onaylayana kadar sitede taslak uyarısı görünür. Onay ofisin beyanıdır, hukuki inceleme değildir. "Yalnız site ve ilan" kipindeki ofiste aşağıdaki 1, 2, 3, 8, 10 ve 13. satırlar yoktur; hazır metinler de bunları anlatmaz.

## Veri toplanan noktalar

| # | Nokta | Veri | Amaç | Saklama yeri | Hukuki not |
| --- | --- | --- | --- | --- | --- |
| 1 | İletişim / ilan bilgi / randevu / değerleme formları | ad soyad, telefon ve/veya e-posta, mesaj; randevu zamanı; değerlemede mülk bilgileri | talebe dönüş | Supabase (`customers`, `leads`, `appointments`) | Onay kutusu **aydınlatma metnini okudum** beyanıdır (açık rıza değildir; ayrı tutulmuştur). Onay zamanı `customers.kvkk_consent_at` alanında. |
| 2 | Form güvenliği | IP adresinden gizli tuzla üretilen özet (takma adlı veri), tarayıcı bilgisi (user-agent) | spam / hız sınırı | `leads.ip_hash`, `leads.user_agent` | Ham IP saklanmaz. |
| 3 | Etkileşim sayaçları | IP ve tarayıcı bilgisinin günlük değişen özeti; ilan görüntüleme, telefon ve WhatsApp tıklaması, favoriye ve karşılaştırmaya ekleme, paylaşma, QR ile geliş | istatistik | `property_events` | Kimliği doğrudan belirlemez ama anonim değildir: **takma adlı kişisel veri**dir (sitedeki gizlilik metniyle aynı). |
| 4 | Çerez tercihi, favoriler, karşılaştırma | tercih ve ilan kimlikleri | kullanıcı deneyimi | liste yalnızca ziyaretçinin tarayıcısında durur (localStorage) | Çerez tercihi sunucuya gönderilmez. Favoriye ya da karşılaştırmaya **ekleme** olayı ilan kimliğiyle sayaca gider (3. satır); favoriler ve karşılaştırma sayfası açılınca ilanları getirmek için kimlikler sunucudan istenir, liste sunucuda saklanmaz. Panelin görünüm tercihi (`ky:admin-theme`) de tarayıcıdadır. |
| 5 | Vercel Web Analytics | sayfa görüntüleme (çerezsiz, kimlik yok) | istatistik | Vercel (ABD/AB) | Yalnızca "analitik" çerez tercihi onaylanırsa yüklenir. |
| 6 | Vercel Speed Insights | sayfa performans ölçümleri (çerezsiz) | performans | Vercel | Web Analytics ile aynı: yalnızca "analitik" çerez tercihi onaylanırsa yüklenir (kiracı siteleri ve KARAYS sayfası). |
| 7 | Hata izleme (isteğe bağlı Sentry / webhook) | hata mesajı, sayfa yolu; e-posta/telefon maskelenir | hata giderme | Sentry (yurt dışı) | Kişisel veri gönderilmemesi için maskeleme var. |
| 8 | Talep bildirim e-postası (Resend) | varsayılan: kişisel veri **yok** | ofisi haberdar etme | Resend (ABD) | `NOTIFY_EMAIL_DETAILS=full` kişisel veri içerir → **yurt dışına aktarım** (KVKK m.9). Varsayılan kapalıdır. |
| 9 | Panel kullanıcıları | ad, e-posta, giriş kayıtları, MFA faktörü | yetkilendirme, güvenlik | Supabase Auth, `audit_logs` | Denetim kayıtlarında e-posta maskelenir; 2 yıl saklama. |
| 10 | CRM (ofisin girdiği) | müşteri bilgileri, görüşme notları | hizmet | Supabase | Ofis veri sorumlusudur. |
| 11 | Barındırma | tüm veriler | hizmet | Supabase (önerilen bölge: Frankfurt), Vercel | Sunucular Türkiye dışındadır (yurt dışına aktarım). |
| 12 | Harita | yok (döşemeler sunucu vekilinden) | konum gösterimi | — | Ziyaretçi IP'si harita sağlayıcısına gitmez. |
| 13 | Talep Radar: kriterlerden ofis içi anonim toplu istatistik | müşterilerin etkin arama kriterlerinden yalnız **sayılar** (bölge, bütçe bandı, tür, oda, özellik, m², kaynak; tekil müşteri sayısı); kimlik, ad, iletişim, kriter başlığı ve not **çıktıda yok** | ofisin bölgesel talep analizi (yalnız kendi müşterileri, aynı ofis içinde) | yeni saklama yok: `crm_radar` / `crm_radar_trend` / `crm_radar_gap` (P5-3 karşılanmamış talep ve en çok aranan ilanlar; yalnız sayı ve ofisin kendi ilanları) mevcut CRM kayıtlarından anlık hesaplar (RLS; danışman yalnız görebildiği müşterileri sayar) | k-anonimlik k=5 (1–4 müşterili hücre gösterilmez, CSV'de "<5"); medyan ≥ 5, %90 ≥ 10 müşteri. Ofisler arası paylaşım yok. CSV indirmesi denetim kaydına yalnız süzgeçle yazılır. Anonimleştirilmiş müşterinin geçmiş kriteri eğilimde sayı olarak kalır (OD-14). |

## Açık rıza gerektirebilecek (şu an YAPILMAYAN) işlemler

- Toplu pazarlama / bülten gönderimi (üründe toplu gönderim yoktur). İzin kutusu "Bana uygun ilan bul" formunda **vardır**: isteğe bağlı, önceden işaretlenmemiş, KVKK beyanından ayrı; işaretlenme zamanı saklanır (`src/components/forms/search-request-form.tsx`).
- Yurt dışına aktarımın açık rızaya dayandırılması.

## Teknik altyapı (hazır)

- Hukuki sayfalar panelden düzenlenir (İçerik › Sayfalar); metin değişince ofis onayı otomatik kalkar; doldurulmamış yer varken onay verilemez.
- `npm run prelaunch -- --production` ofis onayı verilmemiş ya da onaylı olup boş yeri kalmış metinleri kritik hata olarak gösterir.
- Veri dışa aktarma (erişim/taşınabilirlik talepleri): Ayarlar › Veri dışa aktarma.
- Silme: müşteri/talep silme panelden; kalıcı silme ve denetim kaydı mevcut.
