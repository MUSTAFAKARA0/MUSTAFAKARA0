#!/usr/bin/env node
/**
 * Türkiye il / ilçe / mahalle referans verisini CSV'den içe aktarır.
 *
 * KAYNAK: Yalnız lisansı ticari kullanıma ve yeniden dağıtıma izin veren bir veri seti
 * kullanın. Hazır il/ilçe dosyası ve kaynak kuralları: docs/LOCATION_DATA.md
 *
 * CSV biçimi (UTF-8, başlık satırı zorunlu, ayraç ; veya ,):
 *   il;ilce;mahalle;il_kodu;ilce_kodu;mahalle_kodu;enlem;boylam[;adres_adi]
 *   Ankara;Etimesgut;Elvankent;06;;;39.9472;32.6231
 * İsteğe bağlı: tur (mahalle, köy, semt) ve belediye. Aynı ilçede aynı adlı iki yer bunlarla ayrılır; ayrılamıyorsa hata verir.
 * Yalnızca il, ilce, mahalle sütunları zorunludur. adres_adi: mahallenin sitedeki adresi (slug) adından farklıysa.
 * Mahallesi boş satır yalnız il ve
 * ilçeyi (koordinat ilçeye yazılır), ilçesi de boş satır yalnız ili ekler. Aynı adlar tekrar içe aktarılırsa
 * güncellenir (slug anahtarlı upsert); mevcut ilanların bağlantıları bozulmaz.
 *
 * Kullanım:
 *   npm run import:locations -- --file=konumlar.csv            (kuru çalıştırma: ne ekleneceğini gösterir)
 *   npm run import:locations -- --file=konumlar.csv --apply    (veritabanına yazar)
 *
 * Gerekli: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Önce demo projesinde deneyin.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { slugify } from '../src/lib/slug.ts';
import { ayirtEt, baslik, csvOku, turOku } from './konum-listesi.mjs';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
if (typeof flags.file !== 'string') { console.error('✗ --file=<csv> gerekli.'); process.exit(1); }
const apply = Boolean(flags.apply);

// ------------------------------------------------------------------ CSV
const { basliklar, satirlar } = csvOku(readFileSync(flags.file, 'utf8'));
for (const req of ['il', 'ilce', 'mahalle']) if (!basliklar.includes(req)) { console.error(`✗ CSV başlığında "${req}" sütunu yok. Bulunan: ${basliklar.join(', ')}`); process.exit(1); }

const num = (v) => (v === '' || v === undefined ? null : Number(String(v).replace(',', '.')));
const errors = [];
const cities = new Map(); // slug → {name, code}
const districts = new Map(); // citySlug/slug → {...}
const hoods = new Map(); // citySlug/districtSlug/slug → {...}
const ham = [];
satirlar.forEach((v, i) => {
  const il = baslik(v.il ?? ''), ilce = baslik(v.ilce ?? ''), mah = baslik((v.mahalle ?? '').replace(/\s+(mah\.?|mahallesi)$/i, ''));
  if (il.length < 2 || ilce.length === 1 || mah.length === 1 || (mah && !ilce)) { errors.push(`satır ${i + 2}: eksik ad`); return; }
  const tur = turOku(v.tur);
  if (!tur) { errors.push(`satır ${i + 2}: tür mahalle, köy ya da semt olmalı`); return; }
  const c = slugify(il), d = slugify(ilce);
  const lat = num(v.enlem), lng = num(v.boylam);
  if (Number.isNaN(lat) || Number.isNaN(lng)) { errors.push(`satır ${i + 2}: koordinat sayı değil`); return; }
  if ((lat !== null && (lat < 35 || lat > 43)) || (lng !== null && (lng < 25 || lng > 45.5))) { errors.push(`satır ${i + 2}: koordinat Türkiye dışında`); return; }
  if (!cities.has(c)) cities.set(c, { slug: c, name: il, code: v.il_kodu ? v.il_kodu.padStart(2, '0') : null });
  if (!ilce) return;
  if (!districts.has(`${c}/${d}`)) districts.set(`${c}/${d}`, { citySlug: c, slug: d, name: ilce, code: v.ilce_kodu || null, latitude: null, longitude: null });
  if (!mah) { if (lat !== null && lng !== null) Object.assign(districts.get(`${c}/${d}`), { latitude: lat, longitude: lng }); return; }
  ham.push({ il, ilce, ad: mah, tur, belediye: v.belediye ? baslik(v.belediye) : '', slug: v.adres_adi ? slugify(v.adres_adi, 80) : '', code: v.mahalle_kodu || null, latitude: lat, longitude: lng });
});
// Aynı ilçede aynı adlı iki yer birbirinin üstüne yazılmaz: belediye ya da "köy" ekiyle ayrılır, ayrılamıyorsa hatadır
const { kayitlar, cakisan } = ayirtEt(ham);
const ayrilamayan = new Set(cakisan.map((k) => k.anahtar));
for (const k of cakisan) errors.push(`aynı ilçede yinelenen ad: ${k.anahtar} (${k.adet}); belediye ya da adres_adi sütunuyla ayırın`);
for (const k of kayitlar) {
  const c = slugify(k.il), d = slugify(k.ilce);
  if (ayrilamayan.has(`${c}/${d}/${k.slug}`)) continue;
  hoods.set(`${c}/${d}/${k.slug}`, { citySlug: c, districtSlug: d, slug: k.slug, name: k.ad, kind: k.tur, code: k.code, latitude: k.latitude, longitude: k.longitude });
}
console.info(`CSV: ${cities.size} il, ${districts.size} ilçe, ${hoods.size} mahalle${errors.length ? `, ${errors.length} hatalı satır` : ''}`);
errors.slice(0, 10).forEach((e) => console.warn(`  ! ${e}`));
if (!apply) { console.info('KURU ÇALIŞTIRMA: veritabanına yazılmadı. Yazmak için --apply ekleyin.'); process.exit(errors.length ? 2 : 0); }

// ------------------------------------------------------------------ Yazma
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('✗ NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli.'); process.exit(1); }
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
async function all(table, select) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(select).order('id').range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
async function upsert(table, rows, onConflict) {
  // Aynı istekte farklı sütunlu satırlar gönderilirse eksik sütun NULL yazılır ve
  // kayıtlı kod/koordinat silinir; bu yüzden satırlar sütun kümesine göre ayrılır.
  const groups = new Map();
  for (const r of rows) {
    const k = Object.keys(r).join();
    if (groups.has(k)) groups.get(k).push(r);
    else groups.set(k, [r]);
  }
  for (const group of groups.values()) for (let i = 0; i < group.length; i += 500) {
    const { error } = await db.from(table).upsert(group.slice(i, i + 500), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}
await upsert('cities', [...cities.values()].map(({ slug, name, code }) => ({ slug, name, ...(code ? { code } : {}) })), 'slug');
const cityIds = new Map((await all('cities', 'id, slug')).map((c) => [c.slug, c.id]));
await upsert('districts', [...districts.values()].map(({ citySlug, slug, name, code, latitude, longitude }) => ({ city_id: cityIds.get(citySlug), slug, name, ...(code ? { code } : {}), ...(latitude !== null ? { latitude, longitude } : {}) })), 'city_id,slug');
const districtIds = new Map((await all('districts', 'id, slug, city_id')).map((d) => [`${d.city_id}/${d.slug}`, d.id]));
await upsert(
  'neighborhoods',
  [...hoods.values()].map(({ citySlug, districtSlug, slug, name, kind, code, latitude, longitude }) => ({
    district_id: districtIds.get(`${cityIds.get(citySlug)}/${districtSlug}`),
    slug,
    name,
    ...(kind === 'mahalle' ? {} : { kind }),
    ...(code ? { code } : {}),
    ...(latitude !== null && longitude !== null ? { latitude, longitude } : {}),
  })),
  'district_id,slug',
);
console.info('✓ İçe aktarıldı. Sitedeki listeler en geç 1 saat içinde (veya yeniden dağıtımla) güncellenir.');
