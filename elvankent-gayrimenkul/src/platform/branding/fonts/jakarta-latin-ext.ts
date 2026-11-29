// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs
import localFont from 'next/font/local';

/** Plus Jakarta Sans · latin-ext — yalnızca @font-face (aile adı birincil modülle aynı) */
export const PlusJakartaSans = localFont({
  src: [{ path: './ui2/700518eb0373a76e.woff2', weight: '200 800', style: 'normal' }],
  display: 'optional',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+011E-011F, U+0130, U+015E-015F, U+20BA' }],
});
