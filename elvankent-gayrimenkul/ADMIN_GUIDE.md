# Yönetim Paneli Kullanım Kılavuzu

KARAYS, emlak ofisleri için bir yazılım platformudur. Bu kılavuz ofis panelini ekran ekran anlatır. Panel adresi sitenizin adresinin sonuna **`/admin`** eklenerek açılır (ör. `https://ornekemlak.com/admin`).

Menüde yalnızca rolünüzün ve paketinizin izin verdiği bölümler görünür. Burada anlatılan bir ekranı görmüyorsanız önce [roller](#roller-kim-ne-yapabilir) ve [paketler](#hangi-özellik-hangi-pakette) tablolarına bakın. Bazı ekranlarda "güncelleme uygulandığında görünür" yazabilir; bu, özelliğin veritabanı güncellemesinin henüz yapılmadığı anlamına gelir. Teknik yapı için: [ARCHITECTURE.md](./ARCHITECTURE.md).

## Roller: kim ne yapabilir

| İş | Sahip | Yönetici | Danışman | Editör | İzleyici |
| --- | :-: | :-: | :-: | :-: | :-: |
| İlanları görme | ✓ | ✓ | ✓ | ✓ | ✓ |
| İlan ekleme, düzenleme, fotoğraf yükleme | ✓ | ✓ | ✓ | ✓ | – |
| İlan yayınlama, satıldı / kiralandı yapma | ✓ | ✓ | ✓ | – | – |
| İlan silme, geri yükleme | ✓ | ✓ | – | – | – |
| Müşteri, talep, görev, eşleşme görme | ✓ | ✓ | ✓ | – | ✓ |
| Müşteri, talep, görev ekleme ve düzenleme | ✓ | ✓ | ✓ | – | – |
| Müşteri ve talep silme, kişisel bilgileri silme | ✓ | ✓ | – | – | – |
| Randevu yönetme, sunum hazırlama | ✓ | ✓ | ✓ | – | – |
| Analitik | ✓ | ✓ | ✓ | – | ✓ |
| Blog, sayfa ve bölge içerikleri; SEO | ✓ | ✓ | – | ✓ | – |
| Site yönetimi, marka, ayarlar | ✓ | ✓ | – | – | – |
| Kullanıcılar, güvenlik kayıtları, dışa aktarma | ✓ | ✓ | – | – | – |
| Abonelik ve fatura bilgisi; müşteriyi kalıcı silme | ✓ | – | – | – | – |

Danışmanın hangi müşteri, talep ve randevuları göreceğini ofis belirler (bkz. [Ayarlar › Danışman görünürlüğü](#ayarlar)). Sahip ve yönetici her zaman hepsini görür.

**Günlük kullanım özeti**

- **Sahip:** Bugün ekranı, analitik, ekip, abonelik.
- **Yönetici:** ilan onayı, kayıt dağıtımı, site ve ayarlar.
- **Danışman:** Bugün, talepler, müşteriler, eşleşmeler, sunumlar, kendi ilanları.
- **Editör:** ilan hazırlar ve **Onaya gönder** ile iletir; blog, bölge, medya ve SEO'yu yürütür. Müşteri bilgilerini görmez.
- **İzleyici:** kayıtları görür, değiştiremez.

## Hangi özellik hangi pakette

| Özellik | Başlangıç | Profesyonel | Kurumsal |
| --- | :-: | :-: | :-: |
| İlanlar, web sitesi, medya, blog, bölgeler, SEO | ✓ | ✓ | ✓ |
| Talepler, müşteriler, randevular, arama kriterleri | ✓ | ✓ | ✓ |
| Standart satış aşamaları | ✓ | ✓ | ✓ |
| Ziyaretçi etkileşim analitiği | ✓ | ✓ | ✓ |
| Özel alan adı | ✓ | ✓ | ✓ |
| Satış panosu ve özelleştirilebilir aşamalar | – | ✓ | ✓ |
| Müşteri zaman çizelgesi | – | ✓ | ✓ |
| Görevler, takvim | – | ✓ | ✓ |
| KARAYS Match (Eşleşmeler) | – | ✓ | ✓ |
| Sunumlar (müşteriye özel ilan listesi) | – | ✓ | ✓ |
| Satış analitiği, Talep Radar | – | ✓ | ✓ |
| PDF broşür | – | ✓ | ✓ |
| Ekip (danışman) analitiği ve ekip CSV'si | – | – | ✓ |

Kullanıcı, ilan ve depolama sınırları pakete göre değişir. Güncel paketinizi ve kullanımınızı **Ayarlar › Plan ve kullanım** bölümünde görürsünüz (sahip ve yönetici). Tablo, paket kuralları platformda açıkken geçerlidir; kapalıyken ofisinizde daha farklı ekranlar görünebilir.

## Giriş ve hesap

- **Davet:** Ekibe e-postayla davet edilirsiniz. Bağlantıyı açıp şifrenizi belirler ve **Daveti kabul et ve hesabımı etkinleştir** dersiniz; zaten hesabınız varsa mevcut şifrenizle **Daveti kabul et**. Bağlantı 72 saat geçerlidir ve bir kez kullanılır. Süresi dolduysa ofis yöneticinizden yenisini isteyin.
- **Giriş yap:** e-posta ve şifre. İki adımlı doğrulama açıksa ardından telefonunuzdaki 6 haneli kod istenir. Girişten sonra **Bugün** ekranı açılır.
- **Şifremi unuttum:** e-postanıza tek kullanımlık bağlantı gelir. Şifre en az 10 karakter olmalı, harf ve rakam içermelidir. Yeni şifre kaydedilince e-postanıza bağlantısız bir bilgi iletisi gelir; değişikliği siz yapmadıysanız ofis yöneticinize ya da KARAYS'a başvurun.
- **Hesabım** (menünün sol altındaki hesap simgesinden; telefonda önce menüyü açın): ad soyad, **Şifre değiştir**, **İki adımlı doğrulama** ve bildirim tercihleri.
- **İki adımlı doğrulama kurma:** Hesabım › **Kur** › **Kuruluma başla**; telefonunuzdaki doğrulama uygulamasıyla QR kodu okutup kodu girin. Telefonunuzu kaybederseniz ofis sahibinden sıfırlamasını isteyin.
- **Sabah özeti e-postası şu anda kapalıdır.** Hesabım'da "Yakında" yazar ve açılamaz; önceden açtıysanız kapatabilirsiniz.
- Birden fazla ofise üyeyseniz sol üstteki **Ofis değiştir** ile geçiş yaparsınız.

Üst çubukta arama kutusu (ilan no, başlık, ilçe, mahalle, müşteri, telefon), bildirim zili, açık / koyu görünüm düğmesi ve **Yeni ilan** bulunur. Size görev, talep ya da randevu atandığında, yeni eşleşme olduğunda veya müşteriniz sunumu açtığında zilde bildirim görünür.

## İlk kurulum (yeni ofis)

Yeni açılan ofiste sahip ya da yönetici ilk girişte kurulum adımlarına yönlenir: **Hoş geldiniz › Ofis bilgileri › Tasarım › Palet › Önizleme › Tamamla**. Önizleme hiçbir şeyi değiştirmez. **Kurulumu tamamla** dedikten sonra tasarım, renkler ve yazı tipi kilitlenir; değiştirmek için KARAYS ile iletişime geçmeniz gerekir. Logo, ofis adı, iletişim, metinler, menü ve SEO her zaman düzenlenebilir.

Genel bakış ekranındaki **Sitenizi kurun** listesi kalan adımları gösterir: firma bilgileri, logo, iletişim ve adres, tasarım, ilk ilan, SEO, yayın. Sitenin ziyaretçilere açılması KARAYS ekibinin kontrolünden sonra olur.

## Bugün

Günün işlerini tek yerde toplar: geciken ve bugünkü görevler (**Görevlerim**), **Yeni talepler**, **Yaklaşan randevular** (bugün ve sonraki iki gün), **Takibi gelenler**, yeni eşleşmeler, **Bekleyen satış işleri** (14 günden uzun süredir aynı aşamada). Bütün kayıtları gören kullanıcılar **Ekip durumu** bölümünü de görebilir. Üstteki kartlar ilgili bölüme götürür. **Yeni görev** ile hemen görev açabilirsiniz.

Başlangıç paketinde görev bölümü yerine kısa bir bilgi görünür; talepler, randevular ve takipler çalışmaya devam eder.

## Genel bakış

Son 7, 30 ya da 90 günün özeti: aktif ilan, görüntülenme, talep ve randevu kartları; portföy; etkileşim (favori, WhatsApp ve telefon tıklaması, tekil ziyaretçi); talep kaynakları; en çok görüntülenen ve favorilenen ilanlar; popüler konumlar; son ilanlar ve talepler.

## İlanlar

**Liste:** alt menüde Tüm ilanlar, Yeni ilan, Taslaklar, Onay bekleyenler, Aktif ilanlar, Satılanlar, Kiralananlar ve Çöp kutusu vardır. Arama, ilan türü, tarih, kategori ve fiyatla süzebilirsiniz. İlanları seçince toplu işlemler açılır: **Yayınla, Arşivle, Öne çıkar, Çöpe taşı**. Satır menüsünde **Düzenle, Sitede görüntüle / Önizle, Kopyasını oluştur, QR kodu indir, PDF broşür** bulunur.

**Yeni ilan:** ilan türü, emlak tipi ve başlıkla taslak açılır, sonra adımlar gelir. Değişiklikler kendiliğinden kaydedilir. Aynı ilanı başka biri kaydettiyse uyarı görürsünüz; üzerine yazılmaz.

1. **Temel bilgiler:** başlık, tür, fiyat, para birimi, aidat, depozito, pazarlık. Aidat ve depozitonun yanında para birimi seçimi varsa fiyattan ayrı seçilir; yoksa ikisi de ₺ yazılır. Olağan dışı fiyatlarda uyarı çıkar.
2. **Konum:** il, ilçe, mahalle, açık adres (gizli) ve harita noktası. **Sitede gösterim:** *Yaklaşık konum (~200 m)* önerilir; *Sadece mahalle* ya da *Tam konum* seçilebilir. Tam konum için mülk sahibinin onayını alın. Açık adres ziyaretçiye gösterilmez. **Ziyaretçi böyle görecek** kutusu sitedeki haritayı seçiminize göre anında gösterir. Nokta girilmezse mahallenin noktası, o yoksa ilçe ya da il merkezi “yaklaşık” yazısıyla çıkar. **İlçe merkezine dön** yalnız haritayı kaydırır, noktayı değiştirmez.
3. **Özellikler:** alan, oda, bina, arsa / imar, tapu bilgileri ve olanaklar.
4. **Fotoğraflar:** sürükleyip bırakın ya da **Fotoğraf seç**. JPG, PNG, WEBP, AVIF veya HEIC; dosya başına en fazla 50 MB, en az 600×400 px, ilan başına 50 fotoğraf. Büyük dosyalar kesintiden sonra kaldığı yerden sürer. Fotoğraf menüsünde **Kapak fotoğrafı yap, Açıklamayı düzenle, Sola / Sağa döndür, Fotoğrafı değiştir, Öne al, Arkaya al, Sil** vardır.
   Fotoğrafların altındaki **Video ve sanal tur** bölümüne isteğe bağlı bağlantı eklenir; ayrıntısı aşağıdadır.
5. **Açıklama:** ilan metni.
6. **SEO:** arama önizlemesi, başlık, meta açıklama, ilan adresi, paylaşım görseli.
7. **Yayınlama:** kontrol listesi, **Yayınla / Onaya gönder / Satıldı olarak işaretle / Kiralandı olarak işaretle / Arşivle**, vitrin seçenekleri, QR kod (PNG ve baskı için SVG), PDF broşür, performans, fiyat ve işlem geçmişi.

Yayın için gerekenler: başlık (en az 10 karakter), açıklama (en az 50 karakter), fiyat, il ve ilçe, en az bir fotoğraf.

Yayındaki ilanın altında **Uygun müşteriler** bölümü, kriterleri bu ilana uyan müşterileri gösterir (Profesyonel ve Kurumsal).

### İlana video ve sanal tur ekleme

Taşınmazın videosunu ya da üç boyutlu turunu ilan sayfasında, fotoğrafların altında ayrı bir bölümde gösterir.

1. Videoyu YouTube ya da Vimeo'ya, turu Matterport'a yükleyin. Başka sitelerin bağlantısı kabul edilmez. YouTube'da görünürlük **Herkese açık** ya da **Liste dışı** olmalı; **Özel** video sitede açılmaz.
2. İlanı açın, **Fotoğraflar** adımında aşağı inin. Bağlantıyı **Video bağlantısı** ya da **Sanal tur bağlantısı** kutusuna yapıştırıp **Ekle**'ye basın. İlan başına bir video ve bir tur eklenir.
3. Yanındaki adrese tıklayıp doğru video olduğunu kontrol edin. Vazgeçerseniz **Videoyu kaldır** ya da **Sanal turu kaldır**.

- Taslaktaki ilanın videosunu yalnız ofis görür. İlan yayındaysa eklenen ya da kaldırılan bağlantı kaydedilince sitede değişir.
- Ziyaretçi **Videoyu oynat** ya da **Sanal turu aç** düğmesine basmadan video sitesine bağlanılmaz; düğmenin altında hangi siteye bağlanılacağı yazar.
- Kabul edilmeyen bağlantı kutuda kalırsa bütün adımlarda uyarı çıkar. Düzeltene ya da silene kadar ilandaki değişiklikler kaydedilmez ve ilan yayınlanmaz.
- **Kopyasını oluştur** fotoğraflar gibi videoyu ve turu da kopyalamaz; yeni ilana kendi videosunu ekleyin.
- Video ve tur broşürde, müşteri sunumunda ve Excel / CSV dökümünde yer almaz.
- Bölüm görünmüyorsa özellik ofisinizde henüz açılmamıştır.

**Çöp kutusu:** silinen ilan sitede görünmez, geri yüklenebilir. **Kalıcı olarak sil** geri alınamaz.

### Excel'den ilan alma

Elinizdeki ilan listesini tek seferde panele alırsınız: **İlanlar › Excel'den al** (ilan ekleyebilen herkes).

1. **Boş şablonu indir** ile sütun başlıklarını alın, ilanlarınızı alt satırlara yazıp Excel (.xlsx) ya da CSV olarak kaydedin. En fazla 4 MB ve 500 ilan. Formül yerine değer yazın; Durum sütununda **Yayında** yazan satırlar alınır. İlan Türü, Emlak Tipi, Para Birimi, Kat ve Durum sütunlarına yazabileceğiniz değerler ekrandaki **Kabul edilen değerler** listesindedir. Arsada imar türü seçilir: yalnız "Arsa" değil, **Konut İmarlı Arsa**, **Ticari İmarlı Arsa** ya da **Sanayi Arsası** yazın. Katı rakamla yazın (5).
2. **Dosya seç** deyin. Panel satırları tek tek gösterir: **Eklenecek, Hatalı, Dosyada yinelenen, Ofiste zaten var, Sınırı aşıyor, Atlandı**. Hatalı satırda hangi sütunun neden kabul edilmediği yazar. Bu aşamada hiçbir ilan eklenmez.
3. Dosyayı düzeltip yeniden seçin ya da **hatalı satırı atla** kutusunu işaretleyin, sonra **… ilanı taslak olarak ekle** düğmesiyle onaylayın.

İlanlar **taslak** gelir; fotoğraflarını ekleyip yayınlarsınız. Taslaklar da paketinizin ilan sınırına sayılır; sınır aşılıyorsa hiçbiri eklenmez. Portföy numarası aynı kalan ilan yeniden eklenmez, var olan ilan değişmez: aynı dosyayı güvenle yeniden yükleyebilirsiniz. Panele elle girilmiş ilanlar portföy numarasıyla tanınmaz; başlığı ve fiyatı aynıysa yalnız uyarı çıkar.

**Yanlış listeyi aldıysanız:** taslakları silmek tek başına yetmez; çöp kutusundaki ilan da "Ofiste zaten var" sayılır. Ofis sahibi ya da yönetici ilanları **çöp kutusundan kalıcı olarak silsin**, sonra düzelttiğiniz dosyayı yeniden yükleyin. Birkaç ilan yanlışsa silmeden panelden düzeltmek daha kolaydır.

Müşteri ve mal sahibi bilgisi alınmaz: bu bilgileri dosyaya yazmayın. Tanınmayan sütunlar okunmaz. Başlıkta ya da açık adreste telefon ya da e-posta bulunursa satır hatalı sayılır, açıklamada bulunursa uyarı çıkar. Bu denetim yaygın yazımları yakalar, hepsini değil; kişi adını da tanımaz. Dosyayı göndermeden kendiniz de bakın. Yüklenen dosya saklanmaz.

## Müşteri ilişkileri

### Müşteriler

Aynı telefon ya da e-postayla gelen talepler mevcut müşteriye bağlanır. Listeyi ad, telefon, yaşam döngüsü, etiket, sorumlu, arşiv ve bölge (arama kriterine göre) ile süzebilirsiniz. Elle eklemek için **Yeni müşteri**.

Müşteri kartının sekmeleri:

- **Özet:** açık talepler, son temas, yaklaşan randevular, hızlı iletişim.
- **Talepler:** talepler, randevular, paylaşılan sunumlar.
- **Arama kriterleri:** **Yeni kriter** ile müşterinin ne aradığını yazın (amaç, tür, bölge, bütçe, alan, oda, zorunlu ve tercih edilen özellikler). Eşleşmeler ve Talep Radar bu kriterlerle çalışır. **Uygun ilanlar** aynı sekmededir.
- **Görevler** ve **Zaman çizelgesi:** Profesyonel ve Kurumsal.
- **Profil:** müşteri tipi, yaşam döngüsü, etiketler, ek iletişim, sorumlu danışman.
- **Yönetim:** arşivleme, olası kopya kayıtları **Birleştir**, **Kişisel verileri indir (JSON)**, **Kişisel bilgileri sil (KVKK)**, çöp kutusuna taşıma. **Kalıcı olarak sil** yalnız sahiptedir. Kişisel bilgileri silme ve kalıcı silme geri alınamaz.

Notlara sağlık, din gibi özel nitelikli kişisel bilgi yazmayın.

### Talepler

Web sitesindeki formlardan gelen ve **Yeni talep** ile elle girilen talepler buradadır. Ada, kaynağa, sorumluya ve tarihe göre süzebilirsiniz. Talep sayfasında:

- **Satış aşaması**, tahmini işlem değeri ve öncelik.
- **Görüşme geçmişi:** not, arama, WhatsApp, e-posta ya da görüşme kaydı ekleyin. İlk yanıt süresi bu kayıtlardan hesaplanır.
- **Sonraki takip:** tarih verin; günü gelince Bugün ekranında görünür.
- **Üstlen:** ortak havuzdaki talebi kendinize alın.
- **Kritere dönüştür**, **Görev ekle**, randevu ekleme.

Talebi silmek sahip ve yöneticidedir; **Silinenler** sekmesinden geri yüklenir.

### Görevler

Müşteri, talep ya da ilana bağlı işler. **Yeni görev** ile başlık, son tarih, saat, hatırlatma, sorumlu ve öncelik girin. Yuvarlak işarete dokununca görev tamamlanır. Hatırlatma panelde bildirim olarak gelir. Görevi başkasına yalnız sahip ve yönetici atar; ortak görevi **Üstlen** ile alırsınız. Durum, son tarih, öncelik ve sorumluya göre süzebilirsiniz.

#### Tekrarlayan görev

Kira hatırlatma, haftalık ilan kontrolü ya da aylık müşteri araması gibi düzenli işleri bir kez yazarsınız; gerisi kendiliğinden gelir.

1. **Yeni görev** penceresinde **Son tarih** seçin.
2. **Tekrar** alanında **Her gün**, **Her hafta** ya da **Her ay** seçin. İsterseniz **Tekrar bitişi** girin; boş bırakırsanız süresizdir.
3. Görevi bitirince yuvarlak işarete dokunun. Sıradaki görev aynı başlık, not, sorumlu, öncelik ve hatırlatmayla açılır; tarihi ekranda yazar.

- Aynı anda yalnız bir görev açık durur: sıradaki, önceki tamamlanmadan açılmaz. Takvim, **Bugün** ekranı, sabah özeti ve bildirimler de yalnız açık görevi gösterir.
- Geç tamamlarsanız kaçan günler için görev birikmez; bugünden sonraki ilk tekrar açılır (saatsiz görevde bugün de olabilir).
- **Her ay** 29, 30 ya da 31'ine kuruluysa o gün olmayan aylarda ayın son günü alınır, sonraki ay eski güne dönülür.
- Yanlışlıkla tamamladıysanız **Geri al** ya da **Yeniden aç** sıradaki görevi de kaldırır. Sıradakini değiştirdiyseniz o kalır, tekrarı o sürdürür. Sıradakini iptal ettiyseniz tekrar ilk göreve döner; iptal edilen sonradan açılırsa tekrarlanmaz. Sıradakinin tekrarını kaldırdıysanız ilk görev de tekrarlanmaz; ekranda yazar, **Düzenle** ile yeniden seçebilirsiniz.
- Son tarihi değiştirirseniz sonraki görevler yeni tarihe göre açılır. **İptal et** tekrarı da durdurur.
- Sorumlu artık ofiste değilse sıradaki görev **Atanmamış** açılır; sahip ve yönetici görür. Müşteri silinirse tekrar durur. İlan ya da talep silinirse görev onun bağlantısı olmadan sürer. Randevu bağlantısı sonraki göreve taşınmaz.
- Abonelik süresi dolduysa görevi tamamlayabilirsiniz ama sıradaki açılmaz. Yenileyince görevi **Yeniden aç** ile açıp tamamlayın; tekrar sürer.
- **Tekrar** alanı görünmüyorsa özellik ofisinizde henüz açılmamıştır.

### Eşleşmeler (KARAYS Match)

Müşteri kriterleriyle yayındaki ilanlarınızın kesin eşleşmelerini gösterir. Sekmeler: **Yeni, İletildi, İlgisiz, Pasif**. Müşteriye **kendiliğinden mesaj gönderilmez**: siz iletip **Müşteriye ilettim** ya da **İlgisiz** olarak işaretlersiniz. Fiyatı bütçenin biraz dışında kalan ilanlar burada değil, müşteri kartında "bütçeye yakın" başlığıyla görünür.

### Satış panosu

Talepleri aşamalar arasında sürükleyin ya da kartın üzerindeki kutudan aşama seçin. **Kaybedildi** seçilince neden sorulur. **Bana atananlar** yalnız sizin taleplerinizi gösterir. Sahip ve yönetici **Aşamalar** düğmesiyle aşama ekler, adlandırır, sıralar ve arşivler; Kazanıldı ve Kaybedildi sabittir.

Başlangıç paketinde pano yoktur; aşamayı talep sayfasından değiştirirsiniz.

### Takvim ve Randevular

- **Takvim:** randevu ve görevleri **Gün, Hafta, Ay, Liste** görünümünde birlikte gösterir. Kayda dokunup **Zamanı değiştir** ile taşıyın. Aynı danışmanın çakışan randevuları işaretlenir.
- **Randevular:** Yaklaşan, Geçmiş ve İptal edilen listeleri. **Onayla, Tamamlandı, İptal et**; elle eklemek için **Yeni randevu**. Her pakette vardır.

### Sunumlar (müşteriye özel ilan listesi)

**Yeni sunum** ile ilanları seçin, sıralayın, her birine kısa not ekleyin ve bağlantı süresini belirleyin (7–180 gün).

- Paylaşım bağlantısı **yalnız oluşturulduğunda gösterilir**; o anda kopyalayın. Kaybederseniz **Yeni bağlantı üret** deyin; eski bağlantı hemen geçersiz olur.
- Müşteri bağlantıda ilanları görür, **Beğendim / İlgilenmiyorum** diyebilir ve **Randevu iste** formunu doldurabilir. Yanıtlar **Sunum etkinliği** bölümüne düşer, randevu isteği taleplere eklenir.
- Bağlantıyı siz gönderirsiniz; KARAYS müşteriye e-posta, SMS ya da WhatsApp göndermez.
- **İptal et** bağlantıyı kapatır, **Etkinleştir** yeniden açar.

### Analitik

- **Etkileşim:** görüntülenme, tekil ziyaretçi, WhatsApp, telefon, form, favori ve paylaşım sayıları; ilan bazında tablo. Tıklama, aramanın gerçekleştiğini göstermez.
- **Satış:** ilk yanıt süresi, satış hunisi, kaynak dönüşümü, kayıp nedenleri, görev disiplini.
- **Ekip:** danışman bazında karşılaştırma. Yalnız sahip ve yönetici, Kurumsal paket.
- **Talep Radar:** müşterilerinizin etkin arama kriterlerinden nerede, hangi bütçeyle, ne arandığını gösterir. Bölümler: Genel, Talep profili, Eğilim, Karşılanmamış talep, En çok aranan ilanlar. Kişi bilgisi göstermez; 5'ten az müşteriye dayanan sayılar gizlenir. Arz, yalnız sizin yayındaki ilanlarınızdır; piyasa verisi değildir.

Örneklem küçükse "Yetersiz veri" yazar; bu bir hata değildir.

#### Talep Radar'da sayıdan müşteri listesine

"Bu ilçeyi 12 müşteri arıyor" yazısını gördüğünüzde o 12 müşterinin kim olduğunu tek tıkla açarsınız.

1. **Analitik > Talep Radar**'da filtreleri seçin ve altı çizili bir **sayıya** (ya da özet kartına) dokunun. Bölge **adına** dokunmak ise bir alt bölgeye iner.
2. Açılan listede seçiminiz üstte yazar; altında o sayıyı oluşturan müşteriler sıralanır. Satıra dokununca müşteri kartı açılır.
3. Tarayıcının geri tuşu ya da **Talep Radar'a dön** sizi aynı filtreler ve dönemle geri götürür. Sayfanın adresini kaydedebilir ya da ekip arkadaşınıza gönderebilirsiniz.

Bilmeniz gerekenler:

- **Herkes yalnız görme yetkisi olan müşterileri görür.** Sahip ve yöneticide liste Radar'daki sayıyla aynıdır. Danışman, ofisin görünürlük ayarına göre kendi müşterilerini (ya da havuzla birlikte) görür; siz ona 12 kişilik bir bağlantı gönderseniz de listesi daha kısa olabilir. Bu durum listenin üstünde yazar, yetkisi dışındaki kayıtlar gösterilmez.
- "<5" yazan sayı ve sıfır bağlantı değildir.
- Liste açıldığı andaki kayıtlardan hesaplanır; arada kriteri değişen ya da arşivlenen müşteri sayıyı değiştirir.
- **En çok aranan ilanlar** bölümünde müşterileri görmek için ilanın adına dokunun.
- Sayılar altı çizili değilse bu özellik ofisinizde henüz açılmamıştır; sayılar yine doğrudur.

## Web sitesi

**Önce taslak, sonra yayın.** Marka, tasarım, menü, sayfa düzeni ve SEO değişiklikleri **Taslağa kaydet** ile kaydedilir, **Önizle** ile görülür, **Değişiklikleri yayınla** ile siteye çıkar. **Taslağı geri al** yayınlanmamış bütün değişiklikleri siler. Yayınlama yetkisi sahip ve yöneticidedir.

### Marka ve Görünüm

Logo, site simgesi, şirket adı, slogan, ticari unvan, hizmet bölgesi, tanıtım metni, renkler, iletişim, adres ve ofis konumu, çalışma saatleri, sosyal medya. Metin okunabilirliği renklere göre kendiliğinden ayarlanır. **Yetki belgesi numarası** taslağa değil, doğrudan siteye kaydedilir.

### Site yönetimi

| Sekme | Ne yapılır |
| --- | --- |
| Genel | Firma kimliği, marka renkleri, logolar, ana sayfa görseli |
| Tasarım | Ofisinize açılan tasarım aileleri, tema ve ayrıntılar (kurulumda kilitlendiyse görünmez) |
| Ana Sayfa | Bölümleri gösterme, gizleme, sıralama |
| Üst bölüm / Alt bölüm / Menü | Başlık, alt bilgi ve menü öğeleri |
| Sayfalar | Sayfaların görünürlüğü ve başlıkları |
| SEO görünürlüğü / İletişim | Sitenin arama motorlarına açık ya da kapalı olması, genel başlık; telefon, e-posta, adres |
| Alan Adı | Kendi alan adınızı bağlama |
| Geçmiş | Yayın sürümleri; **Geri yükle** ile eski sürüme dönüş, **Farkı gör** ile karşılaştırma |

**Sürümleri karşılaştırma:** Geçmiş sekmesinde **Farkı gör**, o sürümde bir öncekine göre neyin değiştiğini listeler. Üstteki **Sürümleri karşılaştır** kutusundan istediğiniz iki sürümü ya da **Taslak** ile **Yayındaki site**yi seçip **Farkı göster** deyin; yayınlamadan önce neyin değişeceğini böyle görürsünüz. Liste sayfa ve bölüm başlıklarıyla gelir; her satırda **Eklendi, Silindi, Taşındı** ya da **Değişti** ile eski ve yeni hâli yazar. Karşılaştırma siteyi değiştirmez. İlanlar, blog yazıları ve sayfa metinleri site sürümüne dahil olmadığından listede yer almaz.

**Alan adı bağlama:** alan adını ekleyin → gösterilen TXT kaydını alan adı sağlayıcınızda oluşturup **Doğrula** deyin → yönlendirme kaydını ekleyip **Bağlantıyı kontrol et** deyin. Durum **Aktif** olunca site bu adreste açılır. DNS yayılması 48 saati bulabilir.

### Blog / İçerikler

- **Blog yazıları:** **Yeni yazı**; **Taslağı kaydet**, **Yayınla** ya da ileri bir yayın tarihi seçin. Yayın için en az 200 karakter gerekir. Kapak görseli ve SEO alanları vardır.
- **Sayfalar:** Hakkımızda, Hizmetler, KVKK, Gizlilik, Çerez, Kullanım koşulları. **Kaydet ve yayınla** değişikliği hemen siteye çıkarır, taslak yoktur. `{{sirket}}` gibi alanlar şirket bilgilerinizle dolar.
- **Yasal metinler taslaktır** ve hukuki tavsiye değildir. Metni okuyun, ofisinizin gerçekte yaptığına göre düzeltin, köşeli parantezli yerleri doldurun ve onay kutusunu işaretleyin; o zamana kadar sitede taslak uyarısı görünür. Boş yer kaldıkça onay verilemez; hangilerinin boş olduğu kutunun altında yazar. Metni değiştirirseniz onayı yeniden vermeniz gerekir. Onay ofisin kendi beyanıdır; KARAYS metni denetlemez.
- **"Yalnız site ve ilan" kipinde** hazır yasal metinler form, talep kaydı ve görüntülenme sayacı anlatmaz. Kip açılmadan önce kaydettiğiniz metin kendiliğinden değişmez; sayfada uyarı ve **Hazır metne dön** düğmesi çıkar.

### Bölgeler, Medya, SEO ve yönlendirmeler

- **Bölgeler:** il, ilçe ve mahalle rehber sayfaları. O bölgedeki ilanlar ve fiyat aralıkları kendiliğinden eklenir. Doğrulayamadığınız iddialar yazmayın.
- **Medya:** bütün görseller ve depolama kullanımı. Görselleri buradan silebilirsiniz; silme kalıcıdır ve kullanımdaki görsel ilandan ya da yazıdan da kalkar.
- **SEO ve yönlendirmeler:** ana sayfa başlığı ve açıklaması, Google Search Console kodu, paylaşım görseli. **Yönlendirmeler** kaydedildiği anda geçerli olur.

## Yönetim

### Ayarlar

- **Ana sayfa:** başlık, alt başlık, görsel ve yeni ilanlarda konum gösterimi.
- **Bildirimler:** yeni web talebinde e-posta alacak adresler ve **Test e-postası gönder**.
- **Danışman görünürlüğü:** danışman yalnız kendi kayıtlarını, kendi kayıtları ile ortak havuzu ya da bütün kayıtları görür.
- **Veri dışa aktarma:** ilanlar, müşteriler ve talepler; CSV (Excel) ya da JSON. Dosyalar kişisel veri içerebilir, güvenli saklayın.
- **Demo ilanlar:** varsa tek tıkla kaldırma.
- **Plan ve kullanım:** kullanıcı, ilan ve depolama durumu.

### Abonelik (yalnız sahip)

Ayarlar içindeki **Abonelik, fatura bilgisi ve ödeme geçmişi** bağlantısıyla açılır: paket karşılaştırması, abonelik durumu, fatura bilgisi, ödeme geçmişi. **Çevrimiçi ödeme alınmaz**; yenileme ve paket değişikliği için ekrandaki iletişim bilgilerini kullanın.

Abonelik süresi dolduğunda panel uyarı şeridi gösterir; kural kapalıysa şerit yalnız dönem sonunu ve veri indirme önerisini yazar. Platformda abonelik kuralı açıksa ek süreden sonra kısıtlı modda yeni kayıt açılamaz ve sitedeki talep formları kapanır; görüntüleme ve dışa aktarma açık kalır. Süre daha da uzarsa ziyaretçi sitesi askıya alınır. Yenileyince haklar geri gelir; verileriniz otomatik silinmez.

### Kullanıcılar

- **Yeni kullanıcı:** ad, e-posta ve rol girin; kişiye davet gider ve kabul edince ekibe katılır. **Bekleyen davetler** kullanıcı sınırından yer ayırır; **Yeniden gönder** ya da **İptal et** ile yönetilir.
- **Kişi menüsü:** **Devre dışı bırak, Şifre belirleme bağlantısı gönder, İki adımlı doğrulamayı sıfırla, Ekipten çıkar.** Sahip ve yöneticilerin şifre ya da doğrulama sıfırlamasını yalnız iki adımlı doğrulamayla giriş yapmış sahip yapabilir.
- **Kayıt devri:** ayrılan danışmanın müşteri, talep ve randevularını başkasına ya da ortak havuza toplu aktarır.
- **Güvenlik politikası:** sahip, sahip ve yöneticiler için iki adımlı doğrulamayı zorunlu kılabilir.
- Sahip rolünü yalnız sahip verir; yöneticinin rolünü yalnız sahip değiştirir; kimse kendi rolünü değiştiremez.

### Güvenlik / Loglar

Kim, ne zaman, hangi kayıtta ne yaptı. Kategori, kişi ve tarihe göre filtrelenir. Kayıtlar değiştirilemez ve 2 yıl saklanır.

## Platform yöneticisi (`/platform`)

KARAYS konsolu ofis panelinden ayrıdır ve kendi girişi vardır; ofis alan adlarında açılmaz. Yalnız süper admin hesabı girebilir; bu yetki arayüzden verilemez.

| Menü | İş |
| --- | --- |
| Genel bakış | Ofislerin durumu, bekleyen davet ve alan adları, son işlemler |
| Ofisler | **Yeni ofis**, sahip daveti, plan ve abonelik, dönem uzatma, alan adları, KARAYS notları, askıya alma |
| Web Siteleri | **Yeni site oluştur**, tasarım kataloğu, her sitenin düzenleyicisi, yayın durumu ve özellikleri |
| KARAYS talepleri | Tanıtım sayfasındaki formdan gelen başvurular |
| Planlar ve abonelikler | Paket sınırları; ödeme olayları ve ödeme modu |
| Tüm kullanıcılar | Hesaplar ve üyelikler |
| Sistem kayıtları | Bütün ofislerin denetim kayıtları |
| KARAYS ayarları | Tanıtım sayfasının iletişim, SEO ve bildirim ayarları |

- **Yeni ofis:** ofisi açın → sahibe davet otomatik gider → ofis kurulumu tamamlar → siteyi kontrol edip **Web Siteleri** içinden site durumunu **Yayında** yapın.
- **Dönem uzatma** ödeme almaz; yalnız dönem sonunu ileri alır, kaydını tutar ve iki adımlı doğrulama ister.
- **Gerçek ofis:** demo kurulumunda her ofisin sitesinde ve panelinde "DEMO ORTAMI" şeridi görünür. İlk gerçek müşteriniz bu kurulumda başlıyorsa ofis sayfasındaki **Gerçek ofis** kartından **Gerçek ofis olarak işaretle**yi seçin, açılan pencereye ofisin kısa adını yazıp onaylayın.
  - Şerit yalnız o ofiste kapanır. İlan üstündeki DEMO etiketi ve sitenin arama motorlarına kapalı olması (noindex) **değişmez**.
  - **İşareti geri al** ile şerit yeniden açılır. İki işlem de kısa ad onayı ve iki adımlı doğrulama ister, sistem kayıtlarına yazılır.
  - Hiçbir ofis kendiliğinden işaretlenmez; örnek veriyle kurulan kurgusal ofis işaretlenemez.
- **Askıya alma** ofisin sitesini ve panelini hemen kapatır, veriyi silmez. Varsayılan ofis askıya alınamaz.
- **Site düzenleyicisi** ofisle aynı taslağı kullanır: birinin yayını, diğerinin bekleyen değişikliklerini de yayınlar.
- **Tasarımı yeniden açma:** kurulumda kilitlenen tasarım, ofis sayfasındaki **Tasarım ve paleti yeniden aç** ile açılır.

## Sık sorulanlar

- **Fotoğraf "Başarısız" görünüyor:** **Tekrar dene** deyin ya da farklı bir dosya seçin. Yarım kalan yüklemeler 24 saatten sonra kendiliğinden temizlenir.
- **"Özelliği paketinizde bulunmuyor":** özellik paketinize dahil değil; bkz. [paketler](#hangi-özellik-hangi-pakette).
- **Sayfa "yetkiniz yok" diyor:** rolünüz izin vermiyor; ofis yöneticinize başvurun.
- **İlan sitede görünmüyor:** durumunun **Yayında** olduğunu ve çöp kutusunda olmadığını kontrol edin. Değişiklik en geç birkaç dakikada yansır.
- **Marka ya da menü değişikliği sitede yok:** taslakta kalmıştır; **Değişiklikleri yayınla** deyin.
- **Talep e-postası gelmiyor:** Ayarlar › Bildirimler'de adresi kontrol edip test gönderin. Talep her durumda panelde görünür.
- **Eşleşme çıkmıyor:** müşterinin etkin bir arama kriteri ve yayında uygun bir ilan olmalıdır.
- **Müşteri sunumu açamıyor:** bağlantının süresi dolmuş ya da yenilenmiş olabilir; **Yeni bağlantı üret** ile yenisini gönderin.
