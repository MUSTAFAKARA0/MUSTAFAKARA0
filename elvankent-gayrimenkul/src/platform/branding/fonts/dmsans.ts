// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs
// DM Sans: latin-ext önce, latin (birincil) en sonda: çakışan aralıklarda sonraki tanım önceliklidir
import './dmsans-fallback.css';
import './dmsans-latin-ext';

export { DMSans as dmsans } from './dmsans-latin';
