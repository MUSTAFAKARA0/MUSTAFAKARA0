# Degerlendirme: Konsept B "KARAYS Signature"
Index 69/100 · Panel 66/100 · Genel 68/100 (kanit: eval/b/*.png, eval/b/*.mjs)

Engelleyici: (1) panel "Talep kaynaklari 7/7" ekran goruntusunde yok (uydurma); (2) panelde sentetik gunluk grafik, tarihli ipucu ("25.11.2026 · 4 goruntuleme · 1 talep") ile gercek veri gibi okunuyor.
Diger engel yok: JS hatasi 0, tasma 0 (320-1920), dis kaynak 0, menu klavyeyle calisiyor.

Oncelikli duzeltmeler: bkz. teslim mesaji.

---
# Tur 2 (yeniden degerlendirme; kanit: eval/b/r2/, scriptler eval/b/r2.mjs, r2p.mjs)

Index 78/100 · Panel 76/100 · Genel 77/100

| Olcut | Max | Index | Panel |
|---|---|---|---|
| Gorsel kalite | 20 | 16 | 15 |
| Marka kimligi | 15 | 13 | 12 |
| Ozgunluk | 15 | 11 | 11 |
| UX | 15 | 11 | 11 |
| Hareket | 10 | 8 | 8 |
| Mobil | 10 | 8 | 8 |
| Performans | 10 | 8 | 8 |
| Erisilebilirlik | 5 | 3 | 3 |

Engelleyici: yok (JS hatasi 0, tasma 0 @320/390/768/1024/1440/1920, dis kaynak 0, ham hex 0, inline style 0, motion.js 17.8 KB).

Iddia dogrulamasi: 7/7 bolumu kaldirildi (dogru); grafik tarihsiz taramali ornek egri, "Ornek egri · gercek gunluk veri degildir" (dogru, ama eksensiz dekoratif us egrisi); yayin celiskisi cozuldu (dogru); guvenlik cizgileri 4px 5px kesikli (dogru); <900'da adim basina gorsel (dogru, 800/390/320); hero cakismasi cozuldu (1440/1920/768/320); footer 3 sutun hizali; HAREKET artik ust cubuk/menu/panel topbar (dogru); gecis 0-3 + reduce calisiyor; galeri kaymasi uretilemedi (scrollY degismedi: dogru); 44px hedefler 0 ihlal; I-VIII rakamlari tum bolumlerde.

Regresyonlar/kalanlar: 1024 px'te nav iki satira sariyor ("Yayin akisi", "Panel onizlemesi") ve "BILGI ALIN" 3 satir/kucuk ok (index-1024.png); hero cizimi 900-1199 px'te cok soluk; 1920'de cizim govde sarmalindan tasiyor; HAREKET dugmesi mobil menuda CTA'ya bitisik; mobilde ayni ekran goruntusu 5 kez; seviye 3 perdesi cok hafif; panel kenar cubugu alt blogu 900 px'te kat disi; kontrast: gold-700/stone-300 4.42 (<4.5), gold-600/stone-200 2.93 (kullanilirsa buyuk metinde de <3).

---
# Tur 3 (kanit: eval/b/r3/; scriptler r3.mjs, r3p.mjs, r3x.mjs, r3sec.mjs)

Index 85/100 · Panel 82/100 · Genel 83.5/100

DUZELTME (Tur 1 notu): "Talep kaynaklari 7/7" ve "Populer konumlar 62/32" gercek ekran goruntusunde var (before/after-admin-dashboard-d.png). Tur 1'de bunu uydurma saymam YANLISTI; engelleyici degildi. Gercek engel yalnizca sentetik gunluk egri idi (Tur 2'de cozuldu).

| Olcut | Max | Index | Panel |
|---|---|---|---|
| Gorsel kalite | 20 | 17 | 16 |
| Marka kimligi | 15 | 14 | 13 |
| Ozgunluk | 15 | 12 | 12 |
| UX | 15 | 12 | 12 |
| Hareket | 10 | 9 | 8 |
| Mobil | 10 | 8 | 8 |
| Performans | 10 | 9 | 9 |
| Erisilebilirlik | 5 | 4 | 4 |

Engelleyici yok: JS hatasi 0, tasma 0 (320-1920, her iki sayfa), dis kaynak 0, ham hex 0, inline style 0, motion.js 18 KB, hedefler <44px: 0 (390/320/768).
Dogrulananlar: hamburger <=1100 (1180'de hala nav; 1024/768 tek satir); hero cizimi 1024/1440/1920'de net ve sarmal icinde; seviye 3 soldan saga clip-path perdesi + altin kenar (--cv 0->1 olculdu, wipe-02.png), reduce'ta yok; 390'da seviye 3 yok (<768 siniri, tasarim geregi); mobil yayin adimlari 5 farkli kirpim; menu boslugu 24px; panel kenar cubugu 900'e sigiyor; panel barlari gercek sayilarla (94/74/14/13/0/0), konumlar 62/32 gercek; kontrast: gold-800 stone-300 uzerinde 5.54, stone-200 6.85, cream 8.24 (hepsi AA).
Kalan: panel 768'de ust cubuk butonlari 2 satira sariyor ("Siteyi gor", "YENI ILAN"); panel 1920'de icerik solda, sag ~360px bos; ayni olcekte farkli birimler (goruntulenme/favori/talep) tek cubuk setinde; panel altbilgi notu hala "grafik... cizimsel ornek" diyor (egri kalkti, metin eskidi); gold scroll-progress cizgisi sadece galeride "gal-prog" (sayfa geneli degil, ya da cok ince/gorunmez); mobilde hala uzun sayfa (15 bin px); ozgunluk: referanslara yakin editoryal koyu/krem kalip, gorsel zenginlik (fotograf/illustrasyon) sinirli.

---
# Tur 4 (kanit: eval/b/r4/; scriptler r4*.mjs)

Index 87/100 · Panel 85/100 · Genel 86/100

| Olcut | Max | Index | Panel |
|---|---|---|---|
| Gorsel kalite | 20 | 17 | 17 |
| Marka kimligi | 15 | 14 | 13 |
| Ozgunluk | 15 | 12 | 12 |
| UX | 15 | 13 | 13 |
| Hareket | 10 | 9 | 8 |
| Mobil | 10 | 9 | 9 |
| Performans | 10 | 9 | 9 |
| Erisilebilirlik | 5 | 5 | 5 |

Engelleyici yok. JS hatasi 0, tasma 0 (320-1920 + 1181/1150/1000), dis kaynak 0, ham hex 0, inline style 0, motion.js 18.2 KB, hedef<44px 0.
Dogrulananlar: panel 768 ust cubuk tek satir ikonlu (panel-768.png); panel 1920 icerik 388-1804 ortali (panel-1920.png); istatistik iki ayri olcekli grup + aciklama, Portfoy/Populer konumlar 62/32/Talep kaynaklari 7/7 (gercek), dipnot yeniden yazildi; sayfa geneli altin ilerleme cizgisi gorunur (idx-390-*.png); mobil index 12.147 px (15.327'den); bolum kapaklarinda cizgi cizimler + altin kesim isaretleri; galeri sonu "18 / 18 · son aile", sonraki aria-disabled=true ve tiklama etkisiz, sayfa kaymasi yok (gal-end.png); hamburger 1180'de nav, 1150'de hamburger.
Kalan: katalog kapak cizimi (gal-end.png) yatay kuralin uzerine biniyor; hero/kapak cizimleri gorsel zenginlikte sinirli (fotograf yok), ozgunluk tavani 12/15; seviye 3 perdesi yalniz 1440'ta dogrulandi (<768'de 2'ye sinirli); panel: ayni olcekli cubuk yerine iki olcek aciklamasi dogru ama okuma maliyeti yuksek; panel 1024'te yan menu cekmece (kabul edilebilir).

---
# Tur 5 (kanit: eval/b/r5/; script eval/b/r5.mjs)

Index 88/100 · Panel 86/100 · Genel 87/100

| Olcut | Max | Index | Panel |
|---|---|---|---|
| Gorsel kalite | 20 | 18 | 17 |
| Marka kimligi | 15 | 14 | 13 |
| Ozgunluk | 15 | 12 | 12 |
| UX | 15 | 13 | 13 |
| Hareket | 10 | 9 | 8 |
| Mobil | 10 | 9 | 9 |
| Performans | 10 | 9 | 9 |
| Erisilebilirlik | 5 | 5 | 5 |

Engelleyici yok: JS hatasi 0, tasma 0 (320-1920, panel 760/761), dis kaynak 0, ham hex 0, inline style 0, motion.js 18.4 KB, hedef<44px 0 (390/320 her iki sayfa).
Dogrulananlar: kapak cizimleri sayi bandina oturuyor, kural kesilmiyor (l3-cover.png); bolum III Taslak/Onizleme/Canli uclusu (i1440); hero cizimi buyuk, CTA satirina hizali 1440/1920; panel istatistik: altin grup basliklari, cerceveli "olcek: 14" cipi, elmasli ayirac (p1440-02.png); panel 761-1180 simge rayi, tum baglantilarda aria-label, 55x44 hedefler (panel-1024.png); 760'ta cekmece, Escape kapatir; seviye 3 paralaks degisiyor (6 oge); seviyeler 0-3 kalici, reduce->0; galeri durum satiri "Aile N / 18" butondan ve klavyeden guncelleniyor; form dogrulama/basari calisiyor.
Kalan: kapak cizimleri kucuk/cekingen; fotograf/zengin gorsel yok (ozgunluk tavani); rayda marka "K" baglantisi 21x44 (genis hedef <44); panel istatistik iki olcekli yapi hala aciklama gerektiriyor; seviye 3 ek etkisi yalniz parallaks+perde; mobilde yayin adimlari ayni ekran goruntusunun kirpimlari.

---
# Tur 6 (final; kanit: eval/b/r6/; scriptler r6*.mjs)

Index 90/100 · Panel 87/100 · Genel 88.5/100

| Olcut | Max | Index | Panel |
|---|---|---|---|
| Gorsel kalite | 20 | 18 | 17 |
| Marka kimligi | 15 | 14 | 13 |
| Ozgunluk | 15 | 13 | 12 |
| UX | 15 | 13 | 13 |
| Hareket | 10 | 9 | 8 |
| Mobil | 10 | 9 | 9 |
| Performans | 10 | 9 | 9 |
| Erisilebilirlik | 5 | 5 | 5 |

Engelleyici yok. 320/390/768/1024/1440/1920 x (reduce, no-preference) x (index, panel): tasma 0, JS hatasi 0; gizli metin taramasi: yalniz sr-only "KARAYS" logo metni (beklenen); seviye 0 ve JS kapali: gizli 0; seviye 3 (1440/1920): gizli 0; seviye 1 galeri kartlari gorunur oldugunda aciliyor (opaklik 1). Dis kaynak 0, ham hex 0, inline style 0, motion.js 19.5 KB, rayda "K" 71x48.
Dogrulananlar: hero baskisi hareket acikken gorunur (m2-1440-01), sokak cephesi 8 bina cizimi (FIG. 02), 4 basamak yayin cizimi (FIG. 03), kademeli 4 kat cephe (FIG. 06), kapak cizimleri + alt yazilar, cizimler tam cizilip kaliyor (sss-again), panel istatistik: birim cipleri "adet · 30 gun" + tek cumle ozet; 390 panel arama satiri duzgun (44px); mobil index 12.482 px.
Kalan: kapak VII kapi cizimi taban cizgisi rakama degiyor; 390'da cizim alt yazilari ~4 px (okunmaz, dekoratif); sticky ust cubuk yari saydam, kaydirirken alttaki baslik/metin sizar (panel 390 ve koyu 1440); 390 hero'da veri cizgileri govde metninin arkasindan geciyor; fotograf/ozgun gorsel yok (yalniz cizim + gercek ekran); panel iki-olcek yapisi hala aciklama gerektiriyor; seviye 3 fark yaratmakla sinirli.
