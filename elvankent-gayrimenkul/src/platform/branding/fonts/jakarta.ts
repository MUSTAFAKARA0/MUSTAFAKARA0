// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs
// Plus Jakarta Sans: latin-ext önce, latin (birincil) en sonda: çakışan aralıklarda sonraki tanım önceliklidir
import './jakarta-fallback.css';
import './jakarta-latin-ext';

export { PlusJakartaSans as jakarta } from './jakarta-latin';
