# Deneme bitince: ofisin verisini teslim etme ve silme

Kim yapar: veritabanı yetkisi olan teknik sorumlu, KARAYS sahibinin yazılı kararıyla. Tek çalışanı silmek için: [calisan-silme.md](calisan-silme.md). Üç betik vardır:

- `ofis:teslim` tek ofisin bütün verisini bir klasöre çıkarır. Yalnız okur.
- `ofis:sil` ofisi siler. Bayrak verilmezse yalnız sayar, hiçbir şeyi değiştirmez. Ofisin ödemesi varsa en az ödeme bilgisini bırakır.
- `ofis:saklanan` bu bırakılan ödeme bilgisini listeler ve süresi dolunca siler. Bayrak verilmezse yalnız listeler.

Betikler yerel kurulumda denendi. **Canlıda henüz çalıştırılmadı.** İlk canlı kullanımdan önce kopya bir projede deneyin.

## Hazırlık

- `psql` kurulu olmalı. Node.js 22.18 ya da üstü gerekir.
- Ortam değişkenleri: `DB_URL` (doğrudan veritabanı bağlantısı, `postgres` kullanıcısı), `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Değerleri sohbete, belgeye ya da komut satırına yazmayın.
- Ofisin **kısa adı** ve **kimliği** (UUID). İkisini iki kişi ayrı ayrı kontrol etsin.
- Yerel olmayan hedefte her komuta `--canli-onay=<proje>.supabase.co` eklenir. Veritabanı ve depo adresi aynı projeyi göstermiyorsa betik onayla da çalışmaz; bağlandıktan sonra da ikisinin aynı kurulum olduğu denetlenir. Veritabanı bağlantısı şifrelidir (`sslmode` en az `require`).

## Sıra

1. Ofisin yazılı silme isteğini alın.
2. Konsol › Organizasyonlar › ofis › **Kapatıldı**. Site ve panel kapanır, veri durur.
3. Teslim paketini çıkarın:
   ```
   npm run ofis:teslim -- --kisa-ad=ornek-ofis --kimlik=<ofis kimliği> --cikti=/guvenli/klasor/ornek-ofis
   ```
4. Paketi açıp bakın, klasörü sıkıştırıp ofise güvenli yoldan verin. Teslim alındığını yazılı alın.
5. Yeni yedek alın (veritabanı ve dosyalar) ve bittiğini görün.
6. Kuru çalışma. Sayıları, silinecek hesapları ve varsa **KALACAK ödeme bilgisi** bölümünü (tablo ve sütun adıyla) okuyun:
   ```
   npm run ofis:sil -- --kisa-ad=ornek-ofis --kimlik=<ofis kimliği> --paket=/guvenli/klasor/ornek-ofis \
     --yedek-no=<yedek numarası> --yedek-tarihi=2026-12-24T01:30:00Z
   ```
7. "Engel yok" yazıyorsa aynı komuta `--gercekten-sil` ekleyin.
8. Alan adını Vercel'den elle kaldırın (betik adları yazar). Tutanağı saklayın. KARAYS'taki paket kopyasını silin.

Paket ve yedek en çok 24 saatlik olabilir; yedek paketten **sonra** alınmış olmalıdır. Paketten sonra ofiste tek kayıt ya da dosya değişirse betik durur; 3. adımdan yineleyin.

## Pakette ne var

| Klasör | İçerik |
| --- | --- |
| `okunur/` | Excel'de açılan Türkçe listeler: ilanlar (açıklama ve adresle), müşteriler, talepler, görüşmeler, görevler, randevular, sunumlar, üyeler, fotoğraf listesi |
| `fotograflar/`, `marka/` | Özgün fotoğraflar (ilan numarasıyla), logo ve marka görselleri |
| `tablolar/`, `json/` | Bütün kayıtlar, tablo tablo (site metinleri, blog, ayarlar, işlem geçmişi dahil) |
| `dosyalar/` | Sitedeki küçültülmüş görseller ve öteki dosyalar |
| `icerik.json` | Sayımlar, her dosyanın SHA-256 özeti, tarih, ofis kimliği, dışarıda bırakılanlar |

**Teslim edilmeyenler** `icerik.json` içinde nedeniyle yazar:

- Platformun iç kayıtları ve ofis üyesinin üründe okuyamadığı alanlar (KARAYS'ın ofis notları, hak verme nedeni, temizlik kuyrukları gibi).
- Parola, oturum, jeton, özet ve ziyaretçi izi alanları.
- Başka ofislerin verisi; ortak üyenin öteki ofisleri.
- Ofisin üyesi olmayan kişinin (KARAYS yöneticisi, davet edilip hiç üye olmamış kişi) kimlik numarası. Hangi tabloda olursa olsun alan boş bırakılır (metnin içinde geçiyorsa yerine "KARAYS" yazılır); satır, sütun ve sayımlar değişmez, silme denetimi veritabanındaki asıl kayda bakar. Üyelerin numaraları ve kayıt ilişkileri aynen kalır.
  - Ofisten ayrılmış üye ofisin kendi kişisidir, numarası kalır. Ayrıldığı, işlem kaydındaki çıkarma satırından ya da kabul edilmiş davetinden anlaşılır; ikisi de yoksa ya da kişi bugün platform yöneticisiyse alan boş kalır.
  - Kural yalnız duran hesaplara bakar: hesabı daha önce silinmiş kişinin numarası, işlem kaydının hedef ve ayrıntı alanlarında ya da serbest metinde geçiyorsa boşaltılmaz. Bu numara artık bir hesaba karşılık gelmez.

Dosyası depoda bulunamayan görseller `eksik_dosyalar` listesine yazılır ve **silmeyi durdurur**. Ofise yazılı bildirin; kabul ederse silme komutuna `--eksik-dosya-kabul=<listedeki sayı>` ekleyin. Sayı tutmazsa betik yine durur.

- `ortak_dosyalar`: başka ofisin de kullandığı eski dosyalar. Kopyası verilir, depodan silinmez.
- `uygulama_gorselleri`: uygulamayla gelen örnek görseller. Ofise ait değildir, eksik sayılmaz.

## Ne silinir, ne kalır

| Ne | Sonuç |
| --- | --- |
| Ofisin bütün tablolardaki kayıtları | Silinir (tek işlem; hata olursa hepsi geri alınır). Ödemesi olan ofiste aşağıdaki ödeme bilgisi dışında |
| Gerçekleşmiş ödeme ve iade satırları, fatura bilgisi | **Kalır** (aşağıdaki bölüm). Ödemesi olmayan ofiste hiçbir şey kalmaz |
| Fotoğraflar, küçük görseller, logo | Kayıtlardan sonra, paketteki listeden silinir |
| Başka ofisin de kullandığı eski dosya | **Kalır** |
| Yalnız bu ofise bağlı hesaplar | Silinir |
| Başka ofise üye, platform yöneticisi ya da başka ofisin kaydında izi olan hesap | **Kalır**; nedeni yazılır |
| Davetle gelmiş, sonra ofisten çıkarılmış üyenin hesabı | Başka bağı yoksa **silinir** (davet kaydı ofise aittir); kuru çalışmada "eski üye" yazar |
| Davetli olup hiç üye olmamış hesap | Başka bağı yoksa **silinir**; "davetli, üye olmamış" yazar |
| Ofisten çıkarılmış, davet kaydı da olmayan eski üyenin hesabı | **Kalır**; işlem kaydından bulunursa "eski üye, ofise bağı kalmamış" yazar ve Supabase › Authentication'dan elle bakılır. Bugün başka ofise üye ya da platform yöneticisi olan kişi de listede öyle yazar; ona dokunulmaz |
| Ofise bağlı işlem kaydı | Ofisle birlikte silinir (pakette vardır) |
| Ofise bağlanmamış platform işlem kaydı (ofisin açılışı, girişler) | **Kalır**, 2 yıl sonra kendiliğinden temizlenir; silinen hesabın kimliği boşalır |
| Supabase'in kendi giriş günlükleri (`auth.audit_log_entries`; silinen kişinin **e-postası orada kalır**), Vercel ve e-posta sağlayıcısının kayıtları | Betiğin kapsamı dışında |
| Yedekler | Kendi sürelerini bekler ([BACKUP_RESTORE.md](../BACKUP_RESTORE.md)) |

Silme işlemi, öteki ofislerin bütün satırlarının özetini öncesinde ve sonrasında karşılaştırır. Tek satır değişecekse silme geri alınır.

## Ödemesi olan ofiste kalan

Ödeme kayıtları için saklama yükümlülüğü olabilir. Bu yüzden ofis silinirken aynı işlemde yalnız şunlar bırakılır:

| Tablo | Kalan | Silinen ya da yer tutucu yazılan |
| --- | --- | --- |
| `subscription_payment_events` | Yalnız başarılı ödeme ve iade satırları: tutar ve para birimi (yazılmışsa), ödeme ve kayıt anı, durum, tür, dönem sonu, ödeme yolu; elle uzatmada tür, **ödeme tarihi**, dekont / fatura numarası | **Ücretsiz elle uzatma**, başarısız ve bekleyen denemeler, sağlayıcının işlem kimliği ve gövde özeti, abonelik bağı, kaydı giren kişi |
| `subscription_extension_corrections` | Kalan uzatmanın bütün düzeltmeleri: sıra, tür, tutar, para birimi, ödeme tarihi, numara, düzeltme anı | Düzelten kişi ve neden (serbest metin); geçerli türü ücretsiz olan uzatmanın düzeltmeleri |
| `subscription_extension_refunds` | Kalan havalenin iadeleri ve düzeltmeleri: sıra, geçersiz sayıldı mı, tutar, para birimi, iade tarihi, belge numarası, kayıt anı | Yazan kişi ve neden (serbest metin) |
| `org_billing_profiles` | Unvan, vergi ya da kimlik numarası, vergi dairesi, adres | E-posta (`silindi@silindi.invalid` yazılır), son değiştiren kişi |
| `organizations` | Kimlik; fatura bilgisi hiç girilmemişse ofisin adı | Ad (`Saklanan ödeme kaydı`), kısa ad (`saklanan-…`), ilan kodu |

- Liste `scripts/ofis-ortak.mjs` › `saklananTanimi` içindedir. Orada adı geçmeyen sütun kalmaz; sonradan eklenen sütun da kendiliğinden silinir.
- Başarılı ödeme ya da iade satırı yoksa hiçbir şey kalmaz. Türü ve tutarı boş, "iptal" durumundaki eski satır para hareketi sayılmaz.
- **Elle dönem uzatma.** Konsol her uzatmada türünü sorar. "Havaleyle ödendi"de KDV dahil toplam tutar ve ödeme tarihi zorunludur. Yanlış kayıt değiştirilmez; düzeltme ayrı satır olarak eklenir ve **son düzeltme geçerlidir**. Silme geçerli türe bakar:
  - **Ücretsiz:** ödeme sayılmaz; özgün satır ve düzeltmeleri silinir. Başka ödeme yoksa fatura bilgisi de kalmaz. Havale diye girilip ücretsize düzeltilmiş kayıt da böyledir.
  - **Havaleyle ödendi:** ödeme sayılır; özgün satır, bütün düzeltmeleri ve fatura bilgisi kalır. Kaydı giren ve düzelten kişi ile düzeltmenin nedeni saklanmaz: ödemeyi göstermek için gerekmez, neden serbest metindir. Kimin düzelttiği ofis silinene kadar konsolda görünür; gerekiyorsa silmeden önce alın.
  - Bu kayıtları veritabanı korur: sunucu anahtarıyla da değiştirilemez ve silinemez, bu yüzden böyle bir uzatması olan ofis yalnız `ofis:sil` ile silinir. Gösterim betikleri (`scripts/seed-vitrin.mjs`, `scripts/seed-demo.mjs`) ofisi API'den siler; gösterim ofisinde konsoldan uzatma yapıldıysa yenileme ve silme `extension_record_immutable` hatasıyla durur. `supabase/ops/extension_type` paketi uygulanmamışsa konsolda elle uzatma kapalıdır, türü yazılı satır da yoktur.
  - Ofis yalnız geçerli türü, tutarı, ödeme tarihini ve dönem sonunu görür (abonelik sayfası). Teslim paketi de böyledir: ödeme satırında geçerli değer yazar, belge numarası ve yazan boştur; düzeltmeler ile bunların iki işlem kaydı (`subscription.extension_type`, `subscription.extension_corrected`) pakete girmez, `icerik.json` sayısını `haric_satir` olarak yazar.
  - **İade:** havalenin iadesi ayrı kayıttır ve ödeme satırıyla birlikte kalır. Pakette yalnız geçerli iadenin tutarı ve tarihi vardır; belge numarası, neden, düzeltmeler ve iade işlem kayıtları (`subscription.refund_added`, `subscription.refund_corrected`) yoktur. İade ofis silinmeden önce konsola girilmelidir: saklanan kayda sonradan iade eklenemez.
  - Platformun yaptığı işlemlerde paketteki işlem kaydında yapan "KARAYS"tır; ad ve kimlik verilmez.
- **Türü seçilmemiş, tutarı yazılmamış ödeme.** Tür sorulmaya başlamadan önce yapılmış uzatmalar böyledir. Satır havale de olabilir, ücretsiz uzatma da; betik ayıramaz, türünü tahmin etmez. Kuru çalışma bu satırları ayrı sayar ve seçim yapılmadan silmez:
  - `--tutarsiz-odeme=sakla`: eski uzatmalar ödeme sayılır; satır tutarsız kalır; unvan, vergi ya da kimlik numarası ve adres de onunla kalır.
  - `--tutarsiz-odeme=sil`: eski uzatmalar ücretsiz sayılır; satır gider. Başka ödeme (tutarı yazılı ya da "havaleyle ödendi") yoksa fatura bilgisi de gider, ofisten hiçbir şey kalmaz.
  - Seçim ofisin türü bilinmeyen bütün tutarsız satırları için geçerlidir, türü seçilmiş uzatmaları **etkilemez** ve tutanağa yazılır. Tanınmayan değer en başta reddedilir. Uzatma notu (KARAYS notları) iki durumda da silinir; havalenin tutarı yalnız o nottaysa silmeden önce muhasebeye yazın.
- Kalan satır konsolda "Kapatıldı" durumunda görünür; üyesi, sitesi ve girişi yoktur. Durumunu değiştirmeyin: değişirse süresi izlenmez ve silinmez; `ofis:saklanan` onu `!` ile ayrıca yazar.
- Fatura, dekont ve sağlayıcı dökümü bu veritabanında değildir; onların saklanması ayrı iştir.

**Süre dolunca.** Zamanlanmış iş yoktur, yılda bir elle bakılır:

```
npm run ofis:saklanan
npm run ofis:saklanan -- --kisa-ad=saklanan-… --kimlik=<kimlik> --saklama-yili=<5|10>
```

Liste her satır için 5 ve 10 yılın dolacağı günü yazar; süre, ödemenin ait olduğu takvim yılının bitiminden sayılır. Havaleyle ödenen uzatmada yıl, konsola giriş gününden değil yazılan (düzeltildiyse düzeltilen) **ödeme tarihinden** alınır. İadesi varsa son geçerli **iadenin tarihinden** alınır: iade, bağlı olduğu ödeme satırıyla birlikte durur ve birlikte silinir. **Hangi sürenin geçerli olduğuna betik karar vermez**; mali müşavire sorulup `--saklama-yili` ile yazılır. İkinci komuta `--gercekten-sil` eklenince yalnız süresi dolan satırlar silinir. Son satırla birlikte fatura bilgisi ve ofis satırı da gider.

## Betik ne zaman durur

- Kısa ad ile kimlik aynı ofisi göstermiyor, ofis varsayılan ofis ya da "Kapatıldı" değil.
- Paket yok, bozuk, eksik, 24 saatten eski, başka ofisin ya da bugünkü veriden farklı.
- Pakette eksik dosya var ve sayısı `--eksik-dosya-kabul` ile yazılmamış.
- Yedek numarası ya da tarihi yok, yedek 24 saatten ya da paketten eski.
- Veritabanı ile depo aynı kurulum değil.
- Aboneliğin **ödeme sağlayıcısı bağı** duruyor (`subscriptions.provider_subscription_ref` dolu). Kayıtlı iptal bildirimi bu kapıyı açmaz: bildirim hangi sağlayıcı aboneliğine ait olduğunu taşımaz, sonradan başka abonelik bağlanmış olabilir. Bunu geçen bir bayrak ve üründe bağı kaldıran bir ekran yoktur. Önce sağlayıcıda iptal edin, iptali sağlayıcının panelinde görün, sonra bağı teknik sorumlu elle boşaltsın ve teslim paketi yeniden alınsın.
- Tutarı yazılmamış ve türü seçilmemiş ödeme satırı var ve `--tutarsiz-odeme` ile seçim yapılmamış.
- Başka bir ofisin kaydı bu ofisin dosyasını gösteriyor.
- Şemada kararı verilmemiş tablo var. Tablo ofise aitse `organization_id` ve silme bağı eklenmelidir; ofisle ilgisi yoksa `scripts/ofis-ortak.mjs` içindeki `GENEL_TABLOLAR` listesine nedeniyle yazılır.

**Betiğin doğrulayamadığı:** yedeğin gerçekten var, sağlam ve bu ofisi içeriyor olduğu. Numara ve tarih yalnız sizin beyanınızdır; tutanağa da böyle yazılır.

## Yarıda kalırsa

- Kayıtlar silinmeden kesildiyse hiçbir şey değişmemiştir. Baştan çalıştırın.
- Kayıtlar silindi, dosyalar kaldıysa (çıkış kodu 3) **aynı komutu yineleyin**. Betik kaldığı yerden sürer; bu adımda paket 24 saati geçmiş olabilir.
- "Listede olmayan dosya" uyarısı: paketten sonra yüklenmiştir, silinmez. Bakıp elle silin.

Çıkış kodları: 0 tamam, 1 beklenmeyen hata, 2 koruma ya da veritabanı durdurdu, 3 dosya silme bitmedi.

## Yedekten geri dönülürse

Yedek silinen ofisi geri getirir. `…silme-tutanagi.json` dosyalarını saklayın; geri yüklemeden sonra listedeki ofisler yeniden silinir. Daha eski bir yedekte, süresi dolup silinmiş ödeme bilgisi de geri gelebilir; `ofis:saklanan` ile yeniden bakın.

Testler: `tests/unit/ofis-teslim.test.mjs`, `tests/security/ofis-teslim.test.mjs`.
