import type { T } from '@/i18n/cekirdek';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';

const VARSAYILAN: Record<string, 'plan.baslangic' | 'plan.profesyonel' | 'plan.kurumsal'> = {
  baslangic: 'plan.baslangic',
  profesyonel: 'plan.profesyonel',
  kurumsal: 'plan.kurumsal',
};

/** Paket adı veritabanından gelir. Çeviri yalnız adı değiştirilmemiş hazır paketlere uygulanır; konsoldan verilen ad olduğu gibi kalır */
export function planAdi(t: T<(typeof KONSOL_KABUK)['tr']>, plan: { id: string; name: string }): string {
  const k = VARSAYILAN[plan.id];
  return k && plan.name === KONSOL_KABUK.tr[k] ? t(k) : plan.name;
}
