import type { Ceviri } from '@/i18n/cekirdek';
import type { ILAN_ISLEM } from '@/i18n/tr/panel/ilan-islem';

const en = {
  yok: 'Listing not found.',
  yabanci: 'The listing was not found or you do not have access to it.',
  alanlar: 'Please check the highlighted fields.',
  tipGecersiz: 'This property type is not valid.',
  copte: 'This listing is in the bin. Restore it before you edit it.',
  cakismaYukle: 'This listing was changed in another session while you were editing it. The latest version will be loaded.',
  cakisma: 'This listing was changed in another session while you were editing it.',
  vitrinYetkisi: 'You need permission to publish to feature a listing or show it on the home page.',
  paylasimGorseli: 'The sharing image must be a photo of this listing.',
  copteDurum: 'You cannot change the status of a listing in the bin.',
  yayindakiYetki: 'You do not have permission to change the status of published listings.',
  secilmedi: 'No listings selected.',
  enFazla100: 'You can select up to 100 listings at a time.',
  uygulanamadi: 'The action could not be applied to this listing.',
  kopyalanamadi: 'The listing could not be duplicated.',
  kopyalandi: 'Listing duplicated. You can now add photos to the new draft.',
} satisfies Ceviri<typeof ILAN_ISLEM>;
export default en;
