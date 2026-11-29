// node check-contrast.cjs : 4 ofis rengi × açık/koyu için tüm token çiftlerini hesaplar → contrast.md; tokens.css geri dönüş bloğunu üretir.
const fs = require('fs'), T = require('./ofis-theme.js'), pairs = require('./ofis-pairs.js');
let md = '# Kontrast raporu (ofis-theme.js hesabı)\n\nOluşturan: `node check-contrast.cjs`. Metin çiftleri ≥ 4.5:1, metin dışı arayüz (halka, çubuk, kenarlık, dolgu) ≥ 3:1 olmalı. Hiçbir değer elle yazılmadı; döngüyle türetildi.\n\n## Özet (en düşük oran)\n\n| Ofis | Tema | Birincil | En düşük metin oranı | En düşük metin dışı oran | Çift sayısı | Geçti |\n|---|---|---|---|---|---|---|\n';
let det = '', allOk = true;
for (const [k, o] of Object.entries(T.OFFICES)) for (const m of ['light', 'dark']) {
  const t = T.build(o.primary, o.accent, m), p = pairs(t);
  const mt = p.filter(x => x.kind === 't'), mu = p.filter(x => x.kind === 'u');
  const a = mt.reduce((x, y) => x.ratio < y.ratio ? x : y), b = mu.reduce((x, y) => x.ratio < y.ratio ? x : y);
  const bad = p.filter(x => !x.ok); if (bad.length) allOk = false;
  md += `| ${o.name} | ${m === 'light' ? 'açık' : 'koyu'} | ${o.primary} | ${a.ratio.toFixed(2)} (${a.name}) | ${b.ratio.toFixed(2)} (${b.name}) | ${p.length} | ${bad.length ? 'HAYIR ' + bad.map(x => x.name).join(',') : 'evet'} |\n`;
  det += `\n### ${o.name} ${o.primary} · ${m === 'light' ? 'açık' : 'koyu'}\n\nbrand dolgu: \`${t.brand}\` · yazı \`${t.onBrand}\` · hover \`${t.brandHover}\` · yan menü \`${t.sideBg}\` · vurgu \`${t.A}\`\n\n| Çift | Ön | Zemin | Oran | Min | Sonuç |\n|---|---|---|---|---|---|\n` +
    p.map(x => `| ${x.name} | ${x.fg} | ${x.bg} | ${x.ratio.toFixed(2)} | ${x.min} | ${x.ok ? 'ok' : 'HATA'} |`).join('\n') + '\n';
  console.log(`${o.name} ${m}: min metin ${a.ratio.toFixed(2)} min UI ${b.ratio.toFixed(2)} ${bad.length ? 'HATA ' + bad.map(x => x.name) : 'tamam'}`);
}
// dayanıklılık: rastgele 1500 renk + uç renkler (beyaz, siyah, gri, saf kanallar) × 2 tema
let n = 0, fail = 0, worst = 99, seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const cols = ['#ffffff', '#000000', '#808080', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#ffd700', '#fff200'];
for (let i = 0; i < 1500; i++) cols.push(T.toHex([rnd() * 255, rnd() * 255, rnd() * 255]));
for (const c of cols) for (const m of ['light', 'dark']) { const p = pairs(T.build(c, '#b5813a', m)); n++; const b = p.filter(x => !x.ok); if (b.length) { fail++; if (fail < 6) console.log('FAIL', c, m, b.map(x => x.name + ':' + x.ratio.toFixed(2)).join(' ')); } worst = Math.min(worst, ...p.map(x => x.ratio / x.min)); }
console.log(`stres: ${n} kombinasyon, ${fail} başarısız`);
md += `\n## Dayanıklılık testi\n\n${cols.length} renk (1500 rastgele + beyaz, siyah, gri, saf kanallar, sarılar) × açık/koyu = ${n} tema; başarısız: **${fail}**.\n`;
md += '\nGenel sonuç: ' + (allOk ? '8/8 kombinasyonda tüm çiftler geçti.' : 'HATA VAR') + '\n\n## Ayrıntılı tablolar\n' + det;
fs.writeFileSync('contrast.md', md);
// tokens.css geri dönüş bloğu (Elvankent yeşili, açık)
const t = T.build(T.OFFICES.zumrut.primary, T.OFFICES.zumrut.accent, 'light');
let c = fs.readFileSync('tokens.css', 'utf8');
const a0 = c.indexOf('  --bg: #fff;'), a1 = c.indexOf('  --raw-ink: var(--ink)');
const css = T.css(t).slice(7, -1).split(';').filter(x => !/^--(raw-ink|raw-navy|glass|color-scheme)/.test(x)).join(';') + ';\n';
c = c.slice(0, a0) + '  ' + css + c.slice(a1);
fs.writeFileSync('tokens.css', c);
process.exit(allOk ? 0 : 1);
