import type { Ceviri } from '@/i18n/cekirdek';
import type { KAYIT_DEVRI } from '@/i18n/tr/panel/kayit-devri';
import crm from '@/i18n/en/taksonomi/crm';

const en = {
  kimden: 'From',
  danismanSecin: 'Choose an agent',
  pasif: '{ad} (inactive)',
  kime: 'To',
  havuz: 'Shared pool (unassigned)',
  kapanmislar: 'Also transfer closed leads and past appointments',
  kapanmislarAciklama: 'Recommended: the previous agent will not see the past records of these clients either.',
  kayitlariDevret: 'Transfer records',
  onayBaslik: 'Transfer these records?',
  onayAciklama: `The clients assigned to {kimden}, {talepler} and their pending appointments will move to {kime}. {kimden} will lose access to these records immediately (unless visibility is set to "${crm['gorunurluk.all']}").`,
  butunTalepler: 'all their leads',
  acikTalepler: 'their open leads',
  havuza: 'the shared pool',
  devret: 'Transfer',
  devredildi: 'Records transferred. Clients: {musteri}, leads: {talep}, appointments: {randevu}.',
  gorunurluk: 'Agent visibility',
  kaydet: 'Save',
} satisfies Ceviri<typeof KAYIT_DEVRI>;
export default en;
