import type { Ceviri } from '@/i18n/cekirdek';
import type { SATIS_ISLEM } from '@/i18n/tr/panel/satis-islem';

const en = {
  notUzun: 'The note can be up to 300 characters long.',
  tasindi: 'Lead moved.',
  satisKaydedildi: 'Deal details saved.',
  asamaBos: 'The stage name cannot be empty.',
  asamaUzun: 'The stage name can be up to 40 characters long.',
  asamaVar: 'A stage with this name already exists.',
  asamaEklendi: 'Stage added.',
  asamaAdlandirildi: 'Stage name updated.',
  siraGecersiz: 'The order is not valid.',
  siraKaydedildi: 'Stage order saved.',
  asamaArsivlendi: 'Stage archived.',
  asamaEtkin: 'The stage is active again.',
} satisfies Ceviri<typeof SATIS_ISLEM>;
export default en;
