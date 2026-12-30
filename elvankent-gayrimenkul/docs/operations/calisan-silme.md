# Ofisten ayrılan çalışanın hesabını silme

Panelde **Ekipten çıkar** kişinin girişini kaldırır; hesabı, adı ve e-postası durur. Kişi bunların silinmesini isterse
`calisan:sil` betiği kullanılır. Kim yapar: veritabanı yetkisi olan teknik sorumlu, ofis sahibinin yazılı isteğiyle.

Betik yerel kurulumda iki ofisle denendi. **Canlıda henüz çalıştırılmadı.** İlk canlı kullanımdan önce kopya bir projede deneyin.
Hazırlık (ortam değişkenleri, `psql`, `--canli-onay`) [ofis-teslim-silme.md](ofis-teslim-silme.md) ile aynıdır.

## Sıra

1. Ofis sahibinin yazılı isteğini alın.
2. Panel: kişinin üzerindeki müşteri, talep, görev ve randevuları başka bir danışmana devredin.
3. Panel › Kullanıcılar › **Ekipten çıkar**.
4. Hesabın kimliğini (Supabase › Authentication › Users) ve e-postasını iki kişi ayrı ayrı kontrol etsin.
5. Kuru çalışma. Hiçbir şeyi değiştirmez; silinecekleri, kalacakları ve engelleri yazar:
   ```
   npm run calisan:sil -- --kisa-ad=ornek-ofis --kimlik=<ofis kimliği> --calisan=<hesap kimliği> --eposta=<hesabın e-postası>
   ```
6. Yeni yedek alın ve bittiğini görün.
7. Aynı komuta ekleyin: `--yedek-no=<numara> --yedek-tarihi=<ISO 8601> --tutanak=/guvenli/klasor/<yeni dosya>.json --gercekten-sil`
8. Kuru çalışma "metnin içinde geçen kayıtlar" yazdıysa (görüşme notu, görev açıklaması, site ayarı) onları bakıp elle düzeltin.
   Kişinin adı kısa (5 karakterden az), tek sözcük ya da boşsa betik adı metinlerde aramaz ve bunu yazar; adı silmeden önce not edip elle arayın.

## Ne silinir, ne kalır

| Ne | Sonuç |
| --- | --- |
| Hesap, şifre, oturumlar, ad, e-posta, telefon | Silinir |
| Kişinin bildirimleri, favorileri, sabah özeti ayarları, davet kayıtları | Silinir |
| İlan, müşteri, talep, görev, randevu, yazı, görüşme notu ve geçmişleri | **Kalır**; "oluşturan / sorumlu" alanı boşalır |
| İşlem kaydı | **Kalır**; adın yerine "Ayrılan çalışan" yazar |
| Serbest metinde geçen ad ya da e-posta | **Kalır**; betik sayısını söyler (kısa ya da tek sözcüklü adı aramaz, bunu yazar), metne dokunmaz |
| Supabase'in kendi giriş günlükleri (e-posta orada kalır), Vercel ve e-posta sağlayıcısının kayıtları | Betiğin kapsamı dışında |
| Yedekler | Kendi sürelerini bekler ([BACKUP_RESTORE.md](../BACKUP_RESTORE.md)) |

## Betik ne zaman durur

- Hesap kimliği ile e-posta, ya da ofisin kısa adı ile kimliği aynı kaydı göstermiyor.
- Kişi ofisin tek sahibi ya da hâlâ ekipte.
- Kişi başka bir ofise üye, platform yöneticisi ya da başka bir ofisin kaydında izi var. Bu hesaplar bu betikle silinmez.
- Bu ofisten çıkarıldığına ilişkin işlem kaydı yok.
- Yedek numarası ya da tarihi yok, yedek 24 saatten eski, tutanak dosyası verilmemiş ya da zaten var.
- Şemada kararı verilmemiş tablo var.
- Silme öteki ofislerin bir satırını ya da bu ofisin kişi alanı dışındaki bir bilgisini değiştirecekse bütün işlem geri alınır.

Yarıda kesilirse hiçbir şey değişmemiştir; tutanakta "başladı" yazar. Kuru çalışmayla bakıp yeni bir tutanak adıyla yineleyin.

**Yedekten geri dönülürse** hesap geri gelir. Tutanakları saklayın (ad ve e-posta içermezler); geri yüklemeden sonra oradaki hesap kimlikleri yeniden silinir.

Çıkış kodları: 0 tamam, 1 beklenmeyen hata, 2 koruma ya da veritabanı durdurdu. Testler: `tests/security/calisan-sil.test.mjs`.
