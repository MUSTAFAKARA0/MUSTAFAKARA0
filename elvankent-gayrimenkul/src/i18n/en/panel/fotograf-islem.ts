import type { Ceviri } from '@/i18n/cekirdek';
import type { FOTOGRAF_ISLEM } from '@/i18n/tr/panel/fotograf-islem';

const en = {
  sinir: 'A listing can have up to {n} photos.',
  ilanGecersiz: 'This listing is not valid.',
  bicim: 'This file format is not supported. Upload a JPG, PNG, WEBP or AVIF file.',
  dosyaBos: 'The file appears to be empty.',
  boyut: 'This image is too large (50 MB maximum).',
  ilanYabanci: 'The listing was not found or you do not have access to it.',
  ilanCopte: 'You cannot change the photos of a listing in the bin. Restore the listing first.',
  yok: 'Photo not found.',
  yabanci: 'The photo was not found or you do not have access to it.',
  degistirilecekYabanci: 'The photo you want to replace does not belong to this listing.',
  kotaFotograf: 'Your storage quota is full. Delete unused photos or upgrade your plan.',
  kotaGorsel: 'Your storage quota is full. Delete unused images or upgrade your plan.',
  baslatilamadi: 'The upload could not be started. Please try again.',
  beklenmiyor: 'No upload is expected for this photo.',
  yenidenBaslatilamadi: 'The upload could not be restarted. Please try again.',
  kaydedilemedi: 'The photo could not be saved. Please try again.',
  orijinalYok: 'The original file for this photo was not found.',
  depolamaYanitsiz: 'The photo could not be processed right now (storage did not respond). Press “Try again” in a moment.',
  yuklenmemis: 'The file upload does not seem to have finished. Use “Try again” to upload it again.',
  islenemedi: 'There was a problem processing the image. Please try again.',
  iptalEdilemez: 'A finished upload cannot be cancelled; you can delete the photo instead.',
  yalnizHazir: 'Only photos that are ready can be rotated.',
  orijinalsizDondurme: 'This photo cannot be rotated because there is no original file.',
  altUzun: 'The description must be 200 characters or fewer.',
  altKaydedildi: 'Description saved.',
  kapakGuncellendi: 'Cover photo updated.',
  silindi: 'Photo deleted.',
} satisfies Ceviri<typeof FOTOGRAF_ISLEM>;
export default en;
