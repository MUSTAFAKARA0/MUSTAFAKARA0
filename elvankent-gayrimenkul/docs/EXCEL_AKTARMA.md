# Excel'den ilan ve müşteri aktarma

Ofisin doldurduğu veri şablonunu (Excel ya da CSV) operatör bilgisayarından KARAYS'a alan betik: `npm run excel:aktar`. Fotoğraf aktarmaz.

Ofis kendi ilanlarını panelden de alabilir: **İlanlar › Excel'den al** ([ADMIN_GUIDE.md](../ADMIN_GUIDE.md) › Excel'den ilan alma). Dosya okuma ve satır kuralları ortaktır (`scripts/excel-oku.mjs`, `scripts/excel-kurallar.mjs`), ilanın kimliği de aynı yolla türetilir; biriyle alınan ilanı öteki yeniden yazmaz. Panelin farkları: yalnız ilan alır, en fazla 4 MB ve 500 satır, Windows-1254 CSV'yi de okur, açık adreste ve başlıkta telefon ya da e-posta bulunan satırı reddeder, geri alma dosyası üretmez (taslaklar listeden toplu silinir).

## Gerekenler

- Node.js 22.18+ ve PostgreSQL istemcisi (`psql`).
- Ortam: `NEXT_PUBLIC_SUPABASE_URL` ve `DB_URL`. İkisi aynı projeyi göstermeli.
- Ofisin kısa adı ve kimliği. İkisi birlikte yazılır; aynı ofisi göstermiyorsa betik durur.
- **Danışman hesapları aktarımdan önce açılmalı** ve kullanıcılar etkin olmalı. Müşteri, adı aynen eşleşen kullanıcıya atanır; eşleşmeyen ad hatadır. Hücre boşsa müşteri ortak havuza girer.
- Canlıda çalıştırmadan önce yedek alın. Dosya kişisel veri içerir; saklama ve silme kuralları aşağıda, "Kişisel veri" bölümünde.
- Ofis "yalnız site ve ilan" kipindeyse yalnız ilan aktarılır: dosyada müşteri satırı ya da dolu "Açık Adres" hücresi varsa betik durur ve hiçbir şey yazmaz.

## Adımlar

```bash
# 1) Kuru çalışma: hiçbir şey yazmaz, hatalı ve yinelenen satırları listeler
npm run excel:aktar -- --dosya=/yol/ofis.xlsx --kisa-ad=ornek-ofis --kimlik=<ofis kimliği>

# 2) Dosyayı düzeltip yeniden deneyin; sorun kalmayınca aynı komuta --yaz ekleyin
npm run excel:aktar -- --dosya=/yol/ofis.xlsx --kisa-ad=ornek-ofis --kimlik=<ofis kimliği> --yaz

# 3) Geri alma: önce kuru, sonra --yaz ile
npm run excel:aktar -- --geri-al=/yol/aktarim-islem-….json --kisa-ad=ornek-ofis --kimlik=<ofis kimliği>
```

| Bayrak | Ne yapar |
|---|---|
| `--dosya=<.xlsx>` | "İlanlar" ve "Müşteriler" sayfalarını okur; biri yoksa öteki aktarılır |
| `--ilanlar=<.csv>` `--musteriler=<.csv>` | CSV (UTF-8, `;` ya da `,`); biri ya da ikisi |
| `--yaz` | Gerçekten yazar / siler. Yoksa her zaman kuru çalışmadır |
| `--hatalilari-atla` | Hatalı satır varken sağlam satırları yazar. Yoksa tek hatalı satırda hiçbir şey yazılmaz |
| `--mahallesiz-kabul` | Listede olmayan mahalleyi boş bırakıp ilanı yazar. İl ve ilçe için geçerli değildir |
| `--cikti=<klasör>` | Rapor ve işlem dosyasının yeri (varsayılan: kaynağın klasörü). Deponun içi kabul edilmez |
| `--canli-onay=<adres>` | Yerel olmayan hedefte zorunlu (kuru çalışmada da); betik yazılacak değeri söyler |

Çıkış kodu: 0 tamam, 1 beklenmeyen hata, 2 durduruldu ve bir şey yazılmadı, 3 kuru çalışmada düzeltilecek şey var.

## Satır sonuçları

Rapor (`aktarim-raporu-….csv`) Excel'deki satır numarasını, sütunu ve nedeni verir. Müşteri satırlarında ad, telefon ve e-posta yazmaz.

- **Yazılacak**, varsa uyarısıyla (ör. açıklama yayın için kısa).
- **Hatalı:** eksik, listede olmayan ya da belirsiz değer. Betik tahmin etmez: `4,5 milyon`, `5-10` (bina yaşı), `03/04/2024` (gün ve ay sırası belirsiz), `Arsa` (şablondaki türlerden biri değil) ve formüllü hücre hatadır. `4.500.000 TL` okunur ve raporda gösterilir. Müşteri satırındaki hata yalnız sütunu ve nedeni söyler, hücredeki değeri yazmaz.
- **Fiyat ve alan:** Excel `45.000` yazılan hücreyi 45 olarak saklayabilir. Bu yüzden küsuratlı fiyat (`,00` dışında), 1.000'in altındaki fiyat (dövizle kiralıkta 100'ün altı) ve 10 m²'den küçük alan hatadır. 100.000 TL'nin altındaki satılık ve 100 m²'nin altındaki arsa uyarıdır. Bu sınırların üstünde kalan yanlış değerleri betik anlayamaz; yazmadan önce rapora ve birkaç satıra gözle bakın.
- **Telefon:** `+90` ya da `90` ile yazılan numara tam 12 rakam olmalı. Yurt dışı numarası `+` ile başlar.
- **Dosyada yinelenen:** aynı portföy numarası ve içerik; müşteride aynı telefon ya da e-posta. İlk satır yazılır. Aynı portföy numarası farklı içerikle geçiyorsa iki satır da hatalıdır.
- **Ofiste zaten var:** daha önce aktarılmış ya da aynı telefon / e-postayla kayıtlı müşteri.
- **Paket sınırını aşıyor:** tek ilan bile sığmıyorsa hiçbir şey yazılmaz. Taslak ve arşivdeki ilan da sınıra sayılır.
- **Atlandı:** durumu "Yayında" olmayan ilan, şablonun örnek satırı.
- **Uyarı (gizli satır):** gizli ya da süzgeçle saklanmış satırlar da denetlenir ve aktarılır. Raporun başında sayıları yazar; istenmiyorsa dosyadan silinmeli.

## Ne yazılır, ne yazılmaz

- İlan **yalnız taslak** yazılır; fotoğrafı eklendikten sonra panelden yayınlanır. Portföy numarası, "Fotoğraf Var mı" ve şablonda olmayan sütunlar saklanmaz.
- **KVKK onayı ve pazarlama izni boş kalır.** Yalnız dosyada "KVKK Onay Tarihi" ya da "Pazarlama İzni Tarihi" sütunu varsa ve hücrede açık bir tarih yazıyorsa o tarih alınır. "Evet" yazısı hatadır.
- İlk Kayıt Tarihi müşterinin kayıt tarihi olur; boşsa aktarım anı.
- İl, ilçe ve mahalle listesine kayıt eklenmez.
- Bildirim, e-posta, eşleşme ya da görev üretilmez: taslak ilan eşleşmeye girmez. Taslak panelden yayınlanınca eşleşme her zamanki gibi çalışır.
- Her şey tek veritabanı işlemindedir; yarıda kalırsa hiçbir kayıt kalmaz.

## Tekrar çalıştırma

Kaydın kimliği satırdan türetilir: ilanda ofis + portföy numarası, müşteride ofis + ad, telefon ve e-posta. Bu yüzden ek bir alan ya da eşleme dosyası gerekmez ve aynı dosya ikinci kez kopya üretmez; kayıt panelde düzenlenmiş, çöpe atılmış ya da kişisel verisi silinmiş olsa da yeniden yazılmaz. Var olan kayıt güncellenmez: dosyada sonradan yapılan düzeltme panelden girilir.

Sınırlar: portföy numarası değişen satır yeni ilandır. Panelden elle girilmiş ilanlar tanınmaz (KARAYS portföy numarası tutmaz). Çöp kutusundan kalıcı silinen ilan yeniden aktarılabilir. Müşterinin dosyadaki telefonu ya da adı değişmiş, panelde de telefon ve e-postası değişmişse kişi yeni sayılır.

## Kişisel veri

- Aktarılan müşterinin kayıt kimliği ad, telefon ve e-postadan türetilir. Kişisel verisi sonradan silinse de bu kimlik (silme kaydında ve anonim kayıtta) kalır. Kimlikten bilgilere doğrudan dönülemez, ama elinde aynı ad, telefon ve e-posta olan biri aynı hesabı yapıp kişiyi eşleştirebilir.
- Kaynak dosya, raporlar ve işlem dosyası gereksiz yere tutulmamalı. Geri alma ihtimali kalmayınca **işlem dosyasını ve kaynak Excel'i silin**; silinme tarihini baştan ofisle kararlaştırın.
- Aynı kişi dosyada başka yazımla (farklı ad ya da telefon) kalırsa betik onu tanıyamaz ve **silinmiş kişi yeni müşteri olarak geri gelebilir**. Silme isteği gelen kişi Excel'den ve kopyalarından da çıkarılmalı; dosya yeniden aktarılmadan önce buna bakın.

## Geri alma

`--yaz` bir işlem dosyası üretir (`aktarim-islem-….json`); geri alma ihtimali sürdükçe saklayın. Geri alma yalnız o dosyadaki kayıtlara bakar. Aktarımdan sonra düzenlenmiş ya da kendisine fotoğraf, talep, görev, randevu gibi bir kayıt bağlanmış olanı **silmez**, listeler. Yeniden çalıştırmak güvenlidir.

- Araya veritabanı şeması değişikliği girerse bütün kayıtlar "değişmiş" görünebilir; o zaman hiçbiri silinmez.
- İlan numarası sayacı geri sarılmaz; işlem geçmişinde oluşturma ve silme kayıtları kalır.
- Dosya adı `.onaysiz` ile bitiyorsa aktarım yarıda kalmıştır. Kayıtların yazılıp yazılmadığına kuru çalışmayla bakın; yazıldıysa geri alma bu dosyayla yapılır.
