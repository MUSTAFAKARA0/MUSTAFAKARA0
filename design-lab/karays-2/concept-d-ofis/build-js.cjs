// node build-js.cjs : src/*.js (okunur) → kök *.js (yorumsuz, girintisiz; davranış aynı). Minifier yok, yalnız güvenli temizlik.
const fs = require('fs');
for (const f of ['motion.js', 'panel.js', 'ofis-theme.js', 'ofis-pick.js']) {
  let s = fs.readFileSync('src/' + f, 'utf8');
  s = s.replace(/\/\*[\s\S]*?\*\//g, (m, o) => (s[o - 1] === '\n' || o === 0 ? '' : ' '));
  s = s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join('\n');
  s = s.replace(/\n\s*([{}),;.\]])/g, '$1').replace(/([({,\[=]|&&|\|\||\?|:|\+)\n/g, '$1');
  fs.writeFileSync(f, s);
  console.log(f, s.length);
}
