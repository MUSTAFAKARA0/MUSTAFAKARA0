// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs
// Manrope: latin-ext önce, latin (birincil) en sonda: çakışan aralıklarda sonraki tanım önceliklidir
import './manrope-fallback.css';
import './manrope-latin-ext';

export { ApexManrope as manrope } from './manrope-latin';
