#!/usr/bin/env node
/**
 * Türkiye geneli mahalle ve köy listesinden, canlıda sahibin onayıyla çalıştırılacak 01–05 betiklerini üretir.
 * Veritabanına bağlanmaz. Liste depoda durmaz; kaynağın lisansı doğrulanmadan kullanılmaz (docs/LOCATION_DATA.md).
 *
 *   node scripts/mahalle-paketi.mjs --dosya=liste.csv --cikti=<depo dışında bir klasör> --kaynak="Kurum, tarih"
 *
 * CSV (UTF-8): il;ilce;ad;tur;belediye — tur: mahalle ya da koy. Ankara Etimesgut ve Sincan satırları atlanır (kayıtları vardır).
 * Koordinat alınmaz: mahalle noktası yokken harita ilçe merkezini gösterir.
 * Ön koşul: location_data ve location_places runbook'ları uygulanmış olmalı.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { slugify } from '../src/lib/slug.ts';
import { adOku, ayirtEt, csvOku, turOku } from './konum-listesi.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ATLANAN = new Set(['ankara/etimesgut', 'ankara/sincan']);
const LOG = 'public.location_nationwide_log';
const q = (v) => `'${v.replaceAll("'", "''")}'`;

/** CSV metni → { satirlar, atlanan, hatalar } */
export function listeHazirla(csv, ilceler) {
  const { basliklar, satirlar } = csvOku(csv);
  const hatalar = ['il', 'ilce', 'ad', 'tur'].filter((k) => !basliklar.includes(k)).map((k) => `"${k}" sütunu yok`);
  if (hatalar.length) return { satirlar: [], atlanan: 0, hatalar };
  const ham = [];
  let atlanan = 0;
  satirlar.forEach((r, i) => {
    const no = i + 2;
    const yer = `${slugify(r.il ?? '')}/${slugify(r.ilce ?? '')}`;
    const ad = adOku(r.ad ?? '');
    const tur = r.tur ? turOku(r.tur) : null;
    if (!ilceler.has(yer)) hatalar.push(`satır ${no}: il / ilçe listede yok`);
    else if (ad.length < 2 || ad.length > 80 || !slugify(ad)) hatalar.push(`satır ${no}: ad 2–80 karakter olmalı`);
    else if (tur !== 'mahalle' && tur !== 'koy') hatalar.push(`satır ${no}: tür mahalle ya da koy olmalı`);
    else if (ATLANAN.has(yer)) atlanan++;
    else ham.push({ il: slugify(r.il), ilce: slugify(r.ilce), ad, tur, belediye: adOku(r.belediye ?? '') });
  });
  const { kayitlar, cakisan } = ayirtEt(ham);
  hatalar.push(...cakisan.map((k) => `aynı ilçede ayrılamayan ad: ${k.anahtar} (${k.adet})`));
  hatalar.push(...kayitlar.filter((k) => k.ad.length > 80).map((k) => `ad ayırt edici ekle 80 karakteri aşıyor: ${k.il}/${k.ilce}/${k.slug}`));
  return { satirlar: kayitlar, atlanan, hatalar };
}

/** Hazır satırlar → dosya adı: SQL */
export function betikler(satirlar, kaynak) {
  const mahalle = satirlar.filter((s) => s.tur === 'mahalle').length;
  const koy = satirlar.length - mahalle;
  const cizgi = `-- ${'='.repeat(77)}`;
  const bas = (n, ad, ek) => `${cizgi}\n-- Türkiye geneli mahalle listesi — ${n}/5 ${ad}\n--\n-- Kaynak: ${kaynak.replace(/\s+/g, ' ')} · ${mahalle} mahalle, ${koy} köy\n${ek}\n${cizgi}\n`;
  const okur = `-- YALNIZCA OKUR: tek bir SELECT.  PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>`;
  const uygulanmis = `to_regclass('${LOG}') is not null`;
  const iki = `(select d.id from public.districts d join public.cities c on c.id = d.city_id where c.slug = 'ankara' and d.slug in ('etimesgut', 'sincan'))`;
  const tur = `exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'neighborhoods' and column_name = 'kind')`;
  const disarida = `(select count(*) from public.neighborhoods n where n.district_id not in ${iki})`;
  const bag = (t) => `(select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.${t} x)`;
  const korunan = `(select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', n.id, n.district_id, n.name, n.slug, n.latitude::text, n.longitude::text), ',' order by n.id), '')) from public.neighborhoods n where n.district_id in ${iki})`;
  const kayit = [
    ['Etimesgut ve Sincan kayıtları (sayı · özet)', korunan],
    ['İlan konum bağları (sayı · özet)', bag('properties')],
    ['Müşteri ölçütü konum bağları (sayı · özet)', bag('search_criteria_locations')],
    ['Bölge sayfası konum bağları (sayı · özet)', bag('region_pages')],
  ];
  const boyut = `pg_size_pretty(pg_total_relation_size('public.neighborhoods')) || ' / veritabanı ' || pg_size_pretty(pg_database_size(current_database()))`;
  const tablo = (l) => `select sira, kontrol, deger, durum from (\n${l.map(([a, d, s], i) => `  select ${i + 1}${i ? '' : ' as sira'}, ${q(a)}${i ? '' : ' as kontrol'}, ${d}${i ? '' : ' as deger'}, ${s}${i ? '' : ' as durum'}`).join('\n  union all\n')}\n) x\norder by sira;\n`;
  const kural = (kosul, dur) => `case when ${kosul} then 'TAMAM' else ${q(dur)} end`;
  const parca = [];
  for (let i = 0; i < satirlar.length; i += 5000) parca.push(`insert into yeni_liste (il, ilce, ad, slug, tur) values\n${satirlar.slice(i, i + 5000).map((s) => `(${[s.il, s.ilce, s.ad, s.slug, s.tur].map(q).join(',')})`).join(',\n')};`);
  const eklenen = (t) => `(select count(*) from public.neighborhoods n where n.district_id not in ${iki} and n.kind = '${t}')`;
  return {
    '01_preflight.sql': bas(1, 'ÖN KONTROL (KAPI)', okur) + tablo([
      ['Liste yüklü mü', `(${uygulanmis})::text`, `case when ${uygulanmis} then 'BİLGİ: zaten yüklü' else 'TAMAM: yüklü değil' end`],
      ['Tür sütunu (location_places)', `(${tur})::text`, kural(tur, "DUR: önce location_places runbook'u")],
      ['81 il, 973 ilçe (location_data)', `(select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text`, kural('(select count(*) from public.cities) >= 81 and (select count(*) from public.districts) >= 973', "DUR: önce location_data runbook'u")],
      ['Öteki ilçelerde elle eklenmiş mahalle', `${disarida}::text`, `case when ${uygulanmis} then 'BİLGİ: yüklü' when ${disarida} = 0 then 'TAMAM' else 'BİLGİ: 03 bunları listeyle karşılaştırır; farklı kayıt varsa durur' end`],
      ['Mahalle tablosu / veritabanı boyutu', boyut, "'BİLGİ'"],
    ]),
    '02_save_state.sql': bas(2, 'DURUM KAYDI', `${okur}\n-- 04 ile karşılaştırılır: dört satır da aynı kalmalı.`) + tablo(kayit.map(([a, d]) => [a, d, "'KAYDET'"])),
    '03_apply.sql': bas(3, 'UYGULAMA', '-- Tek işlem; hata olursa hiçbir şey değişmez. psql ile çalıştırılır (SQL Editor için büyük). Önce mahalleleri ilçeye göre okuyan\n-- uygulama sürümü yayında olmalı.\n--   psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql') + `begin;
set local lock_timeout = '3s';
set local statement_timeout = '120s';

do $koruma$
begin
  if ${uygulanmis} then raise exception 'DUR: liste zaten yüklü'; end if;
  if not ${tur} then raise exception 'DUR: önce location_places runbook''u'; end if;
  if (select count(*) from public.cities) < 81 or (select count(*) from public.districts) < 973 then raise exception 'DUR: önce location_data runbook''u'; end if;
end
$koruma$;

create temporary table liste_once on commit drop as select ${kayit.map(([, d], i) => `${d} as k${i}`).join(', ')};
create temporary table yeni_liste (il text not null, ilce text not null, ad text not null, slug text not null, tur text not null) on commit drop;
${parca.join('\n')}

-- Önceki geri almada kullanıldığı için kalan satır listedekiyle aynıysa yerinde kalır; başka elle eklenmiş kayıt varsa durulur
do $elle$
begin
  if exists (
    select 1 from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id
     where n.district_id not in ${iki}
       and not exists (select 1 from yeni_liste v where v.il = c.slug and v.ilce = d.slug and v.slug = n.slug and v.ad = n.name and v.tur = n.kind)
  ) then raise exception 'DUR: öteki ilçelerde listede olmayan mahalle var'; end if;
end
$elle$;

create table ${LOG} (neighborhood_id integer primary key, created_at timestamptz not null default now());
alter table ${LOG} enable row level security;
revoke all on ${LOG} from public, anon, authenticated;

with eklenen as (
  insert into public.neighborhoods (district_id, name, slug, kind)
  select d.id, v.ad, v.slug, v.tur from yeni_liste v join public.cities c on c.slug = v.il join public.districts d on d.city_id = c.id and d.slug = v.ilce
  on conflict (district_id, slug) do nothing
  returning id
)
insert into ${LOG} (neighborhood_id) select id from eklenen;

do $kontrol$
begin
  if ${eklenen('mahalle')} <> ${mahalle} or ${eklenen('koy')} <> ${koy} then raise exception 'KONTROL: mahalle ya da köy sayısı beklenen değil; işlem geri alınıyor'; end if;
  if not exists (select 1 from liste_once o where ${kayit.map(([, d], i) => `o.k${i} = ${d}`).join(' and ')}) then raise exception 'KONTROL: var olan kayıt ya da bağ değişti; işlem geri alınıyor'; end if;
end
$kontrol$;
commit;

analyze public.neighborhoods;
`,
    '04_postflight.sql': bas(4, 'SON KONTROL', `${okur}\n-- 1–4, 02 ile AYNI; 5–8 TAMAM.`) + tablo([
      ...kayit.map(([a, d]) => [a, d, "'BİLGİ: 02 ile karşılaştırın'"]),
      ['Listedeki mahalle / köy', `${eklenen('mahalle')}::text || ' / ' || ${eklenen('koy')}::text`, kural(`${eklenen('mahalle')} = ${mahalle} and ${eklenen('koy')} = ${koy}`, 'HATA')],
      ['Aynı ilçede yinelenen ad', `(select count(*) from (select 1 from public.neighborhoods group by district_id, name, kind having count(*) > 1) x)::text`, kural(`not exists (select 1 from public.neighborhoods group by district_id, name, kind having count(*) > 1)`, 'HATA')],
      ['Mahallesi olmayan ilçe', `(select count(*) from public.districts d where not exists (select 1 from public.neighborhoods n where n.district_id = d.id))::text`, kural('not exists (select 1 from public.districts d where not exists (select 1 from public.neighborhoods n where n.district_id = d.id))', 'HATA')],
      ['Günlük istemciye kapalı', `(select count(*) from information_schema.role_table_grants where table_name = 'location_nationwide_log' and grantee in ('anon', 'authenticated', 'PUBLIC'))::text`, kural(`not exists (select 1 from information_schema.role_table_grants where table_name = 'location_nationwide_log' and grantee in ('anon', 'authenticated', 'PUBLIC'))`, 'HATA')],
      ['Mahalle tablosu / veritabanı boyutu', boyut, "'BİLGİ'"],
    ]),
    '05_rollback.sql': bas(5, 'GERİ DÖNÜŞ', '-- Listenin eklediği ve ilan, müşteri ölçütü, bölge sayfası ya da semt adında KULLANILMAYAN satırlar silinir; kullanılan kalır\n-- (yeniden uygulama bu satırları yerinde bırakır; ikinci geri alma onları silmez).') + `begin;
set local lock_timeout = '3s';
set local statement_timeout = '120s';

do $koruma$
begin
  if to_regclass('${LOG}') is null then raise exception 'DUR: liste yüklü değil'; end if;
end
$koruma$;

lock table public.properties, public.region_pages, public.search_criteria_locations in share row exclusive mode;
-- Silinen her satır için ilan tablosunun baştan sona taranmasını önler; işlem sonunda kalkar
create index location_nationwide_gecici_idx on public.properties (neighborhood_id) where neighborhood_id is not null;

delete from public.neighborhoods s
 where s.id in (select neighborhood_id from ${LOG})
   and not exists (select 1 from public.properties a where a.neighborhood_id = s.id)
   and not exists (select 1 from public.region_pages a where a.neighborhood_id = s.id)
   and not exists (select 1 from public.search_criteria_locations a where a.neighborhood_id = s.id)
   and not exists (select 1 from public.neighborhood_aliases a where a.neighborhood_id = s.id);

drop index public.location_nationwide_gecici_idx;
drop table ${LOG};
commit;

select (select count(*) from public.neighborhoods) as kalan_mahalle;
`,
  };
}

/** Depodaki 81 il / 973 ilçe */
export const ilceKumesi = () => new Set(csvOku(readFileSync(new URL('../supabase/data/konum/il_ilce.csv', import.meta.url), 'utf8')).satirlar.map((r) => `${slugify(r.il)}/${slugify(r.ilce)}`));

function calistir(args) {
  const b = Object.fromEntries(args.map((a) => /^--([a-z]+)=(.+)$/s.exec(a)?.slice(1) ?? [a, '']));
  const dur = (m) => {
    console.error(`✗ ${m}`);
    process.exit(1);
  };
  for (const k of ['dosya', 'cikti', 'kaynak']) if (!b[k]) dur(`--${k}=… gerekli`);
  if (Object.keys(b).some((k) => !['dosya', 'cikti', 'kaynak'].includes(k))) dur('tanınmayan bayrak');
  const cikti = path.resolve(b.cikti);
  if (`${cikti}${path.sep}`.startsWith(`${KOK}${path.sep}`)) dur('--cikti depo dışında olmalı: liste herkese açık depoya girmez');
  const { satirlar, atlanan, hatalar } = listeHazirla(readFileSync(b.dosya, 'utf8'), ilceKumesi());
  if (hatalar.length || !satirlar.length) dur(`${hatalar.length} hata\n${hatalar.slice(0, 20).join('\n') || 'liste boş'}`);
  mkdirSync(cikti, { recursive: true });
  for (const [ad, sql] of Object.entries(betikler(satirlar, b.kaynak))) writeFileSync(path.join(cikti, ad), sql);
  console.info(`✓ ${satirlar.length} satır (${satirlar.filter((s) => s.tur === 'koy').length} köy), Etimesgut ve Sincan'dan ${atlanan} satır atlandı → ${cikti}`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) calistir(process.argv.slice(2));
