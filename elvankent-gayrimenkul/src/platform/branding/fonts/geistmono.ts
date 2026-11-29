// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs
// Geist Mono: latin-ext önce, latin (birincil) en sonda: çakışan aralıklarda sonraki tanım önceliklidir
import './geistmono-fallback.css';
import './geistmono-latin-ext';

export { GeistMono as geistmono } from './geistmono-latin';
