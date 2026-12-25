import { MobileContactBar } from '@/components/property/contact-panel';
import { StickyContactBar } from '@/components/property/sticky-contact-bar';

/** Tüm ilan detayı düzenlerinde ortak: masaüstü yapışkan çubuk + mobil tek satırlık çubuk */
export function DetailContactBars({
  propertyId,
  tel,
  whatsapp,
  priceLabel,
  referenceNo,
  formEnabled,
}: {
  propertyId: string;
  tel: string | null;
  whatsapp: string | null;
  priceLabel: string;
  referenceNo: string;
  formEnabled: boolean;
}) {
  // Form yok, telefon ve WhatsApp da yoksa çubuğun yapacağı iş yoktur
  if (!formEnabled && !tel && !whatsapp) return null;
  return (
    <>
      <StickyContactBar propertyId={propertyId} tel={tel} whatsapp={whatsapp} priceLabel={priceLabel} referenceNo={referenceNo} watchId="iletisim-kutusu" formEnabled={formEnabled} />
      <MobileContactBar propertyId={propertyId} tel={tel} whatsapp={whatsapp} priceLabel={priceLabel} formEnabled={formEnabled} />
    </>
  );
}
