import type { Ceviri } from '@/i18n/cekirdek';
import type { SATIS } from '@/i18n/tr/panel/satis';

const en = {
  baslik: 'Sales board',
  asamalarBaslik: 'Sales stages',
  paketBaslik: 'The Kanban sales board is included in the Professional and Enterprise plans',
  paketAciklama: 'On the Starter plan you can move leads through the standard sales stages from the lead list and the lead page.',
  etkinDegil: 'The sales board is not active yet',
  etkinDegilAciklama: 'The board will appear here once the sales stages update has been applied.',
  ekipUyesi: 'Team member',
  musteri: 'Client',
  aciklama: 'Drag leads between stages, or choose a stage on the card. Won and lost deals from the last 30 days are shown.',
  tumTalepler: 'All leads',
  banaAtananlar: 'Assigned to me',
  asamalar: 'Stages',
  acikTalep: 'Open leads',
  hattakiDeger: 'Estimated pipeline value',
  kazanilan: 'Won (90 days)',
  kaybedilen: 'Lost (90 days)',
  enSik: '{adet} · most common: {neden}',
  panoSiniri: 'The board shows up to 500 open leads; the rest are in the lead list.',
  asamaPaketBaslik: 'Custom stages are included in the Professional and Enterprise plans',
  asamaPaketAciklama: 'The Starter plan uses the standard sales stages.',
  asamaEtkinDegil: 'Sales stages are not active yet',
  asamaAciklama: 'Name and order the stages to suit the way your office works. Won and Lost are fixed; a stage with open leads cannot be archived.',
  asamaKisitli: 'Your subscription is restricted: stages cannot be changed at the moment.',
} satisfies Ceviri<typeof SATIS>;
export default en;
