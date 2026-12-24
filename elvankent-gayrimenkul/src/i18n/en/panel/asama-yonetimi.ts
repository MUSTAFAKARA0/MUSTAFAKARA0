import type { Ceviri } from '@/i18n/cekirdek';
import type { ASAMA_YONETIMI } from '@/i18n/tr/panel/asama-yonetimi';

const en = {
  baglantiYok: 'The server could not be reached. Check your connection and try again.',
  acikAsamalar: 'Open stages (in order)',
  acik: '{n} open',
  acikUyarisi: 'at this stage; move the leads before you archive it',
  yukari: 'Move {asama} up',
  asagi: 'Move {asama} down',
  arsivle: 'Archive the {asama} stage',
  kazanildiSabit: 'Deal won (fixed)',
  kaybedildiSabit: 'Deal lost (fixed)',
  yeniAd: 'New stage name',
  yeniIpucu: 'New stage (e.g. Valuation)',
  ekle: 'Add',
  arsivlenmis: 'Archived stages',
  geriAl: 'Restore',
  asamaAdi: 'Name of the {asama} stage',
  adiKaydet: 'Save name',
} satisfies Ceviri<typeof ASAMA_YONETIMI>;
export default en;
