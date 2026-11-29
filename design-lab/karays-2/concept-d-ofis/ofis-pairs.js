/* Yalnız test: token çiftleri ve oranları (üretimde yüklenmez). node check-contrast.cjs kullanır. */
const T = require('./ofis-theme.js');
module.exports = function pairs(t) {
  const P = [], add = (n, f, b, m, k) => P.push([n, f, b, m, k || 't']);
  ['bg', 'bg2', 'bg3', 'surf', 'surf2', 'brandSoft'].forEach((b) => ['ink', 'ink2', 'ink3', 'brandInk', 'brandText'].forEach((f) => add(f + '/' + b, f, b, 4.5)));
  add('onBrand/brand', 'onBrand', 'brand', 4.5); add('onBrand/brandHover', 'onBrand', 'brandHover', 4.5);
  ['sunSoft', 'surf', 'bg2', 'bg3'].forEach((b) => add('sunInk/' + b, 'sunInk', b, 4.5));
  add('live/liveSoft', 'live', 'liveSoft', 4.5);
  ['sideBg', 'sideBg2', 'sideAct', 'sideHover'].forEach((b) => add('sideInk/' + b, 'sideInk', b, 4.5));
  ['sideBg', 'sideBg2', 'sideHover'].forEach((b) => { add('sideInk2/' + b, 'sideInk2', b, 4.5); add('sideInk3/' + b, 'sideInk3', b, 4.5); add('sideHi/' + b, 'sideHi', b, 3, 'u'); add('sideFocus/' + b, 'sideFocus', b, 3, 'u'); });
  add('sideFocus/sideAct', 'sideFocus', 'sideAct', 3, 'u');
  add('sideHiFg/sideHi', 'sideHiFg', 'sideHi', 4.5); add('sideBg/sideInk (monogram)', 'sideBg', 'sideInk', 4.5); add('sideSun/sideBg', 'sideSun', 'sideBg', 3, 'u');
  ['surf', 'bg2', 'bg3'].forEach((b) => ['draw', 'sun', 'lineUi'].forEach((f) => add(f + '/' + b, f, b, 3, 'u')));
  ['bg', 'surf', 'bg2', 'bg3', 'brandSoft'].forEach((b) => add('focus/' + b, 'focus', b, 3, 'u'));
  /* ek: devre dışı yayın düğmesi + gerekçe metni */
  add('ink3/bg3 (devre dışı Yayınla)', 'ink3', 'bg3', 4.5); add('ink2/surf (gerekçe metni)', 'ink2', 'surf', 4.5);
  return P.map((p) => { const r = T.ratio(t[p[1]], t[p[2]]); return { name: p[0], fg: t[p[1]], bg: t[p[2]], min: p[3], kind: p[4], ratio: r, ok: r >= p[3] }; });
};
