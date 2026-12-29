import type { MediaSource } from '@/modules/media/variants';

/** Haritada gösterilen bir ilan (sunucudan tarayıcıya giden biçim): yalnız herkese açık alanlar */
export interface MapListing {
  id: string;
  href: string;
  title: string;
  lat: number;
  lng: number;
  /** Kısa fiyat (iğne) */
  price: string;
  /** Tam fiyat (kart) */
  priceLabel: string;
  /** Nokta ilanın kendisi değil, çevresi ya da bir merkez */
  approximate: boolean;
  /** Yaklaşık noktanın ne olduğu */
  note: string | null;
  cover: (MediaSource & { alt_text: string | null; blur_data_url: string | null }) | null;
}
