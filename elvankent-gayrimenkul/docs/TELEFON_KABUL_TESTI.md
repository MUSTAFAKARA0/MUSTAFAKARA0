# Telefon kabul testi (gerçek cihaz)

**Güncellendi: 30.12.2026.** Otomatik testler Android ve iPhone **ekran profilinde** çalışır; gerçek telefonun yerini tutmaz. Bu liste yalnız gerçek telefonda bakılacakları içerir (yaklaşık 10 dakika). Teknik bilgi gerekmez.

- Hiçbir adımda form **göndermeyin**; "Kaydet", "Yayınla", "Sil", "Gönder" düğmelerine **basmayın**. Böylece kimseye ileti gitmez, kayıt değişmez.
- B ve C bölümü, içinde deneme ilanı olan **örnek ofiste** yapılır; gerçek bir ofisin sitesinde yayında ilan olmayabilir.
- Sorun olursa: **adım numarası + ekran görüntüsü + telefon modeli ve sürümü + tarayıcı (Safari / Chrome)**. Müşteri adı ya da telefonu görünüyorsa üstünü kapatın.

## A. KARAYS tanıtım sitesi

| Adım | Ne yapılır | Beklenen |
| --- | --- | --- |
| TEST-01 | `karays.com` adresini açın | Birkaç saniyede açılır, sayfa sağa sola kaymaz |
| TEST-02 | En alta kaydırıp yukarı dönün | Üst çubuk yerinde durur, boş kalan bölüm olmaz |
| TEST-03 | Menüyü açın, bir başlık seçin | Menü tam ekran açılır; seçince kapanır ve bölüme gider |
| TEST-04 | Tanıtım videosunu oynatın | Dokunmadan başlamaz; duraklatma, ileri sarma ve tam ekran çalışır |
| TEST-05 | "Sık sorulanlar"da bir soruya iki kez dokunun | Yanıt açılır, sonra kapanır |

## B. Örnek ofisin sitesi

| Adım | Ne yapılır | Beklenen |
| --- | --- | --- |
| TEST-06 | Bir ilanda fotoğrafa dokunun; kaydırın, iki parmakla büyütün, kapatın | Tam ekran açılır, akıcı geçer; kapatma düğmesi saatin ve çentiğin altında kalmaz |
| TEST-07 | İlanda bağlantı kopyalama düğmesine dokunun, Notlar'a yapıştırın | "Bağlantı kopyalandı" yazar; ilanın adresi yapışır |
| TEST-08 | "Randevu talep et" › ada birkaç harf yazıp silin, tarih seçin. **Göndermeyin** | Klavye açılınca sayfa büyümez, kutu klavyenin arkasında kalmaz; tarih kutuda görünür |
| TEST-09 | İlanlarda "Filtreler" › bir oda sayısı › "Sonuçları göster" | Pencere alttan açılır; düğme ekranın alt çizgisinin arkasında kalmaz |

## C. Örnek ofisin paneli

| Adım | Ne yapılır | Beklenen |
| --- | --- | --- |
| TEST-10 | Örnek ofisin hesabıyla girin | "Bugün" ekranı açılır |
| TEST-11 | Menüden İlanlar, Müşteriler, Talepler ve Takvim'i açın | Her sayfa açılır, yana kaymaz; menünün en altına inilebilir |
| TEST-12 | Talepler › "Yeni talep"; pencereyi en alta kaydırıp çarpıyla kapatın | Pencere ekrana sığar, arkadaki sayfa kaymaz |
| TEST-13 | Var olan ilan › Fotoğraflar › "Fotoğraf seç"; hiçbir şey seçmeden vazgeçin | Telefonun fotoğraf menüsü açılır; vazgeçince bir şey değişmez |
| TEST-14 | Telefonu yan çevirip düzeltin; tarayıcıyı kapatıp açın | Ekran düzelir, oturum açık kalır |
| TEST-15 | "Çıkış yap", sonra tarayıcının geri oku | Giriş sayfası gelir; geri okla müşteri bilgisi **görünmez** |

Gönderme, yükleme ve yayınlama gerektiren adımlar gerçek ofiste değil, ayrı demo ortamında yapılır: [DEMO_SETUP.md](./DEMO_SETUP.md) › "Telefon kabul testi".

---

## İki adımlı doğrulama (MFA) kurulumu — kendi hesabınız

Bu işlemi siz yaparsınız; kimse sizin yerinize açamaz.

1. **Uygulama:** Telefonunuza şunlardan birini kurun: **Google Authenticator**, **Microsoft Authenticator** veya parola yöneticinizin doğrulama özelliği (1Password, Bitwarden).
2. **Panel:** `…/admin` › sol menü (☰) › en altta hesap menüsü › **Hesabım** › **İki adımlı doğrulama** bölümü › **Kur**.
3. **Kuruluma başla** düğmesine basın. Ekranda bir QR kod çıkar.
4. Doğrulama uygulamasında **"+" / "Hesap ekle" › "QR kodu tara"** ile bu kodu taratın.
   - Bilgisayardan kuruyorsanız QR'ı telefonla taratın. Telefondan kuruyorsanız **"QR kodunu tarayamıyorum"**a basın, gösterilen anahtarı **Kopyala** ile alıp uygulamada **"Kurulum anahtarı gir / elle gir"** ile yapıştırın.
5. Uygulamada görünen **6 haneli kodu** "Uygulamadaki kod" alanına yazın › **Kurulumu tamamla**.
6. Deneme: Çıkış yapın, tekrar girin. Şifreden sonra kod istenir › kodu girin › **Doğrula ve devam et**.

**Yedekleme (önemli):** Bu sistemde ayrı "yedek kurtarma kodları" **yoktur**. Telefonunuzu kaybetme riskine karşı:
- 4. adımda gösterilen **kurulum anahtarını** (QR'ın yanındaki metin) parola yöneticinize "Ofis paneli MFA anahtarı" başlığıyla kaydedin; yeni telefona aynı anahtarla kurabilirsiniz. Anahtarı ekran görüntüsü olarak galeride, e-postada veya mesajda saklamayın.
- Google Authenticator'da Google hesabı yedeklemesini veya Microsoft Authenticator'da bulut yedeğini açabilirsiniz.
- Son çare: Supabase › Authentication › Users › hesabınız › **MFA factors** › faktörü silin; sonra panelden yeniden kurun (yalnızca Supabase hesabınıza erişen kişi yapabilir).
- Ofis çalışanları için: ofis sahibi Panel › Kullanıcılar › kişi › ⋯ › **İki adımlı doğrulamayı sıfırla**.

Ofis genelinde zorunlu yapmak (isteğe bağlı): Panel › **Kullanıcılar** › **Güvenlik politikası** › "Sahip ve yöneticiler için iki adımlı doğrulama zorunlu" (önce kendi MFA'nızı kurmuş olmalısınız).
