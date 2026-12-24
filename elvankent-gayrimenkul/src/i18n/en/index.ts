import type { Kayit } from '@/i18n/cekirdek';
import { EN_KARAY } from '@/i18n/en/karay';
import { EN_KONSOL } from '@/i18n/en/konsol';
import { EN_ORTAK } from '@/i18n/en/ortak';
import { EN_PANEL } from '@/i18n/en/panel';
import { EN_SITE } from '@/i18n/en/site';
import { EN_TAKSONOMI } from '@/i18n/en/taksonomi';

/** Bütün İngilizce kayıt. YALNIZ sunucu.ts içe aktarır: istemci paketine girmez. */
export const EN: Kayit = { ...EN_ORTAK, ...EN_TAKSONOMI, ...EN_SITE, ...EN_PANEL, ...EN_KONSOL, ...EN_KARAY };
