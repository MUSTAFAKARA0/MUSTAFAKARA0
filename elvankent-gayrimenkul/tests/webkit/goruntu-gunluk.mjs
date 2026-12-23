// Seçili WebKit ekran görüntülerini küçük JPEG olarak günlüğe basar (EKRB64|ad|parça|toplam|veri); yalnız sentetik demo verisi
import { existsSync } from 'node:fs';
import sharp from 'sharp';
const [dir] = process.argv.slice(2);
const ad = ['karay', 'karay-menu', 'video', 'ilan', 'randevu-formu', 'site-menu', 'panel-menu', 'panel-bugun', 'panel-ilanlar', 'panel-takvim', 'panel-site', 'yeni-talep', 'yeni-gorev', 'yeni-randevu', 'fotograflar', 'konsol-genel'];
for (const p of ['safari-iphone', 'safari-masaustu'])
  for (const a of p === 'safari-iphone' ? ad : ['karay', 'ilan', 'panel-takvim', 'yeni-gorev', 'konsol-genel']) {
    const f = `${dir}/${p}-${a}.png`;
    if (!existsSync(f)) continue;
    const b = (await sharp(f).resize({ width: p === 'safari-iphone' ? 390 : 900 }).jpeg({ quality: 55 }).toBuffer()).toString('base64');
    const n = Math.ceil(b.length / 8000);
    for (let i = 0; i < n; i++) console.log(`EKRB64|${p}-${a}|${i}|${n}|${b.slice(i * 8000, (i + 1) * 8000)}`);
  }
