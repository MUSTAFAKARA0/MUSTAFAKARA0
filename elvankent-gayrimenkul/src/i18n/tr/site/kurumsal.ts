import { modul } from '@/i18n/cekirdek';

/**
 * Kurumsal sayfaların varsayılan metni (modules/content/default-pages.ts): ofis kendi metnini yazana kadar görünür. Metinler
 * Markdown'dır; {{sirket}} gibi alanlar ofis ayarından dolar (fillPlaceholders). Yasal metinler BURAYA GİRMEZ ve çevrilmez.
 */
export const KURUMSAL = modul('site/kurumsal', {
  'baslik.about': 'Hakkımızda',
  'aciklama.about': 'Ofisimiz, çalışma şeklimiz ve iletişim bilgilerimiz.',
  /** `metin.about` içindeki parça: hizmet bölgesi girilmemişse çıkarılır */
  bolgeParcasi: ', {{hizmet_bolgesi}}',
  'metin.about': `{{sirket}}, {{hizmet_bolgesi}} gayrimenkul alım, satım ve kiralama süreçlerinde danışmanlık hizmeti sunar.

## Nasıl çalışırız?

- Her gayrimenkulü yerinde inceler, bilgileri eksiksiz ve doğru şekilde paylaşırız.
- Fiyatlandırmayı bölgedeki güncel ilanlar ve piyasa koşullarıyla birlikte değerlendiririz.
- Süreç boyunca alıcı, satıcı, kiracı ve mülk sahibini düzenli olarak bilgilendiririz.`,
  'baslik.services': 'Hizmetlerimiz',
  'aciklama.services': 'Satış, kiralama, fiyat analizi ve tapu süreçlerinde danışmanlık.',
  'metin.services': `## Satış danışmanlığı

Gayrimenkulünüzü doğru alıcıyla buluşturmak için ilandan tapuya kadar süreci birlikte yönetiriz.

- Mülkün yerinde incelenmesi ve bilgilerin eksiksiz derlenmesi
- İlan metni ve fotoğraf hazırlığı
- Alıcı adaylarıyla görüşme ve randevu organizasyonu
- Tapu devrine kadar evrak ve adım takibi

## Kiralama

Mülk sahibi ve kiracı için anlaşılır ve güvenli bir kiralama süreci sunarız.

- Kiracı adaylarıyla ön görüşme
- Kira sözleşmesi hazırlığında destek
- Teslim ve demirbaş tutanağı

## Piyasa ve fiyat analizi

Bölgedeki benzer ilanlara ve güncel piyasa koşullarına göre gerçekçi bir fiyat aralığı belirlemenize yardımcı oluruz. Resmi değerleme raporu için SPK lisanslı değerleme uzmanlarına yönlendiririz.

## Tapu ve evrak süreçleri

Alım-satım ve kiralama işlemlerinde gerekli belgeler ve resmi adımlar konusunda yol gösteririz.`,
});
