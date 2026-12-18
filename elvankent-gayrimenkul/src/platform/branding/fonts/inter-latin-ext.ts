// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs
import localFont from 'next/font/local';

/** Inter · latin-ext — yalnızca @font-face (aile adı birincil modülle aynı) */
export const ApexInter = localFont({
  src: [{ path: './ui2/e59d1b8ab492c94b.woff2', weight: '100 900', style: 'normal' }],
  display: 'optional',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+011E-011F, U+0130, U+015E-015F, U+20BA' }],
});
