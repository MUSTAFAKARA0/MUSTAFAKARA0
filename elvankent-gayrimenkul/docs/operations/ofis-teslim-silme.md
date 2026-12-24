# Deneme bitince: ofisin verisini teslim etme ve silme

Kim yapar: veritabanı yetkisi olan teknik sorumlu, KARAYS sahibinin yazılı kararıyla. İki betik vardır:

- `ofis:teslim` tek ofisin bütün verisini bir klasöre çıkarır. Yalnız okur.
- `ofis:sil` ofisi siler. Bayrak verilmezse yalnız sayar, hiçbir şeyi değiştirmez.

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
6. Kuru çalışma. Sayıları ve silinecek hesapları okuyun:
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

Dosyası depoda bulunamayan görseller `eksik_dosyalar` listesine yazılır ve **silmeyi durdurur**. Ofise yazılı bildirin; kabul ederse silme komutuna `--eksik-dosya-kabul=<listedeki sayı>` ekleyin. Sayı tutmazsa betik yine durur.

- `ortak_dosyalar`: başka ofisin de kullandığı eski dosyalar. Kopyası verilir, depodan silinmez.
- `uygulama_gorselleri`: uygulamayla gelen örnek görseller. Ofise ait değildir, eksik sayılmaz.

## Ne silinir, ne kalır

| Ne | Sonuç |
| --- | --- |
| Ofisin bütün tablolardaki kayıtları | Silinir (tek işlem; hata olursa hepsi geri alınır) |
| Fotoğraflar, küçük görseller, logo | Kayıtlardan sonra, paketteki listeden silinir |
| Başka ofisin de kullandığı eski dosya | **Kalır** |
| Yalnız bu ofise bağlı hesaplar | Silinir |
| Başka ofise üye, platform yöneticisi ya da başka ofisin kaydında izi olan hesap | **Kalır**; nedeni yazılır |
| Davetle gelmiş, sonra ofisten çıkarılmış üyenin hesabı | Başka bağı yoksa **silinir** (davet kaydı ofise aittir); kuru çalışmada "eski üye" yazar |
| Davetli olup hiç üye olmamış hesap | Başka bağı yoksa **silinir**; "davetli, üye olmamış" yazar |
| Ofisten çıkarılmış, davet kaydı da olmayan eski üyenin hesabı | **Kalır**; işlem kaydından bulunursa "eski üye, ofise bağı kalmamış" yazar ve Supabase › Authentication'dan elle bakılır. Bugün başka ofise üye ya da platform yöneticisi olan kişi de listede öyle yazar; ona dokunulmaz |
| Ofise bağlı işlem kaydı | Ofisle birlikte silinir (pakette vardır) |
| Ofise bağlanmamış platform işlem kaydı (ofisin açılışı, girişler) | **Kalır**, 2 yıl sonra kendiliğinden temizlenir; silinen hesabın kimliği boşalır |
| Supabase'in kendi giriş günlükleri, Vercel ve e-posta sağlayıcısının kayıtları | Betiğin kapsamı dışında |
| Yedekler | Kendi sürelerini bekler ([BACKUP_RESTORE.md](../BACKUP_RESTORE.md)) |

Silme işlemi, öteki ofislerin bütün satırlarının özetini öncesinde ve sonrasında karşılaştırır. Tek satır değişecekse silme geri alınır.

## Betik ne zaman durur

- Kısa ad ile kimlik aynı ofisi göstermiyor, ofis varsayılan ofis ya da "Kapatıldı" değil.
- Paket yok, bozuk, eksik, 24 saatten eski, başka ofisin ya da bugünkü veriden farklı.
- Pakette eksik dosya var ve sayısı `--eksik-dosya-kabul` ile yazılmamış.
- Yedek numarası ya da tarihi yok, yedek 24 saatten ya da paketten eski.
- Veritabanı ile depo aynı kurulum değil.
- Ofisin **ödeme kaydı** ya da ödeme sağlayıcısında aboneliği var. Saklama yükümlülüğü olabilir; önce mali müşavir ve hukukçu karar verir. Bunu geçen bir bayrak yoktur.
- Başka bir ofisin kaydı bu ofisin dosyasını gösteriyor.
- Şemada kararı verilmemiş tablo var. Tablo ofise aitse `organization_id` ve silme bağı eklenmelidir; ofisle ilgisi yoksa `scripts/ofis-ortak.mjs` içindeki `GENEL_TABLOLAR` listesine nedeniyle yazılır.

**Betiğin doğrulayamadığı:** yedeğin gerçekten var, sağlam ve bu ofisi içeriyor olduğu. Numara ve tarih yalnız sizin beyanınızdır; tutanağa da böyle yazılır.

## Yarıda kalırsa

- Kayıtlar silinmeden kesildiyse hiçbir şey değişmemiştir. Baştan çalıştırın.
- Kayıtlar silindi, dosyalar kaldıysa (çıkış kodu 3) **aynı komutu yineleyin**. Betik kaldığı yerden sürer; bu adımda paket 24 saati geçmiş olabilir.
- "Listede olmayan dosya" uyarısı: paketten sonra yüklenmiştir, silinmez. Bakıp elle silin.

Çıkış kodları: 0 tamam, 1 beklenmeyen hata, 2 koruma ya da veritabanı durdurdu, 3 dosya silme bitmedi.

## Yedekten geri dönülürse

Yedek silinen ofisi geri getirir. `…silme-tutanagi.json` dosyalarını saklayın; geri yüklemeden sonra listedeki ofisler yeniden silinir.

Testler: `tests/unit/ofis-teslim.test.mjs`, `tests/security/ofis-teslim.test.mjs`.
