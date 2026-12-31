#!/usr/bin/env node
/**
 * Yedekten TEK OFİSİ kurtarma provası (yalnız yerel, kurgusal veri). Tarif: docs/BACKUP_RESTORE.md › "Tek ofisi kurtarma provası"
 *
 *   DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
 *   DRILL_URL=postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres node scripts/ofis-kurtarma-provasi.mjs
 *
 * 1. İki kurgusal ofis kurar, gece yedeğinin betiğiyle yedek alır, yedeği ayrı bir geçici veritabanına yükler.
 * 2. Birinci ofisin müşteri, talep ve ilanlarını siler; ikinci ofise yedekten sonra yeni kayıt ekler.
 * 3. Yalnız birinci ofisin EKSİK satırlarını yedekten geri getirir (var olan satıra yazmaz).
 * 4. Denetler: birinci ofisin yedekteki her satırı yerinde, kopuk bağ yok, ikinci ofisin bütün tabloları aynı.
 * pg_dump ve pg_restore sunucunun ana sürümünde (17) olmalı. Tablo listesi elle tutulmaz (scripts/ofis-ortak.mjs). Geçici veritabanı, yedek ve ofisler sonunda silinir.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ofisSilSql } from '../tests/support/ofis-temizle.mjs';
import { ad, Dur, kapsamBelirle, katalogOku, metin, ofisKosulu, OTURUM } from './ofis-ortak.mjs';

const YEREL = /^postgres(ql)?:\/\/([^@/?#]*@)?(127\.0\.0\.1|localhost)(:\d{1,5})?\/[A-Za-z0-9_]+$/;
const BETIKLER = path.dirname(fileURLToPath(import.meta.url));
const { DB_URL, DRILL_URL } = process.env;
for (const [k, v] of Object.entries({ DB_URL, DRILL_URL })) {
  if (!v || !YEREL.test(v)) {
    console.error(`✗ ${k} yerel bir veritabanı adresi olmalı; prova uzak adreste çalışmaz`);
    process.exit(2);
  }
}

const sql = (adres, komut) => execFileSync('psql', [adres, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: komut, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const jsonlar = (adres, sorgu) => sql(adres, `begin read only; ${OTURUM} ${sorgu}; rollback;`).split('\n').filter(Boolean).map((s) => JSON.parse(s));
const say = (adres, sorgu) => Number(sql(adres, `${sorgu};`));

/** Tabloda yazılabilen sütunlar (hesaplanan sütuna yazılmaz) */
const sutunlar = (adres, tablo) => sql(adres, `select string_agg(quote_ident(attname), ', ' order by attnum) from pg_attribute where attrelid = ${metin(`public.${tablo}`)}::regclass and attnum > 0 and not attisdropped and attgenerated = '';`);

/** Ofisin her tablosu için satır sayısı ve özeti */
function parmakIzi(adres, kapsam, kimlik) {
  const parcalar = kapsam.kapsam.map((t) => `select json_build_object('t', ${metin(t.ad)}, 'h', (select count(*) || ':' || coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), '') from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)}))::text`);
  return Object.fromEntries(jsonlar(adres, parcalar.join(' union all ')).map((r) => [r.t, r.h]));
}

/** Yedekte olup hedefte olmayan satırlar tek işlemde yazılır; tetikleyiciler kapalıdır (bildirim, işlem kaydı, sayaç yan etkisi olmaz) */
function geriGetir(kaynak, hedef, yonetici, kapsam, kimlik) {
  const adimlar = [];
  for (const t of kapsam.kapsam) {
    if (!t.pk.length) throw new Dur(`${t.ad}: birincil anahtar yok, satır eşleştirilemez`);
    const satirlar = jsonlar(kaynak, `select to_jsonb(t)::text from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)}`);
    if (!satirlar.length) continue;
    const s = sutunlar(hedef, t.ad);
    adimlar.push(
      `with y as (insert into public.${ad(t.ad)} (${s}) overriding system value select ${s} from jsonb_populate_recordset(null::public.${ad(t.ad)}, ${metin(JSON.stringify(satirlar))}::jsonb) on conflict (${t.pk.map(ad).join(', ')}) do nothing returning 1) select json_build_object('t', ${metin(t.ad)}, 'n', (select count(*) from y))::text;`,
    );
  }
  const cikti = sql(yonetici, `begin; set local standard_conforming_strings = on; set local session_replication_role = replica;\n${adimlar.join('\n')}\ncommit;`);
  return Object.fromEntries(cikti.split('\n').filter(Boolean).map((s) => JSON.parse(s)).filter((r) => r.n).map((r) => [r.t, r.n]));
}

/** Yedekteki satırlardan hedefte birebir bulunmayanlar (tablo: sayı) */
function eksikler(kaynak, hedef, kapsam, kimlik) {
  const oku = (adres, t) => new Set(jsonlar(adres, `select json_build_object('h', md5(t::text))::text from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)}`).map((r) => r.h));
  const out = {};
  for (const t of kapsam.kapsam) {
    const yerinde = oku(hedef, t);
    const n = [...oku(kaynak, t)].filter((h) => !yerinde.has(h)).length;
    if (n) out[t.ad] = n;
  }
  return out;
}

/** Tetikleyiciler kapalı yazıldığı için bağlar ayrıca denetlenir: üst satırı olmayan satır sayısı */
function kopukBaglar(adres, katalog, kapsam, kimlik) {
  const bizim = new Set(kapsam.kapsam.map((t) => t.ad));
  const out = {};
  for (const b of katalog.baglar.filter((x) => x.sema === 'public' && bizim.has(x.tablo))) {
    const esit = b.sutunlar.map((s, i) => `h.${ad(b.hedefSutunlar[i])} = t.${ad(s)}`).join(' and ');
    const n = say(adres, `select count(*) from public.${ad(b.tablo)} t where ${ofisKosulu(kapsam, b.tablo, 't', kimlik)} and ${b.sutunlar.map((s) => `t.${ad(s)} is not null`).join(' and ')} and not exists (select 1 from ${ad(b.hedefSema)}.${ad(b.hedef)} h where ${esit})`);
    if (n) out[`${b.tablo}(${b.sutunlar.join(',')})`] = n;
  }
  return out;
}

const kos = (betik, args, env) => execFileSync('bash', [path.join(BETIKLER, betik), ...args], { env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const kosul = (dogru, ileti, ayrinti = {}) => {
  if (!dogru) throw new Dur(`beklenen olmadı: ${ileti} ${JSON.stringify(ayrinti)}`);
  console.log(`  ✓ ${ileti}`);
};

const ek = randomBytes(3).toString('hex');
const klasor = mkdtempSync(path.join(tmpdir(), 'ofis-kurtarma-'));
const ofisler = [];
let gecici = null;
let kod = 0;

function ofisKur(kisa) {
  const onek = `K${[...randomBytes(3)].map((b) => String.fromCharCode(65 + (b % 26))).join('')}`;
  const kimlik = sql(DB_URL, `insert into public.organizations (slug, name, reference_prefix, status) values (${metin(`kurtarma-${ek}-${kisa}`)}, ${metin(`Kurtarma ${kisa}`)}, ${metin(onek)}, 'active') returning id;`);
  ofisler.push(kimlik);
  const o = metin(kimlik);
  sql(DB_URL, `insert into public.organization_settings (organization_id, display_name) values (${o}, ${metin(`Kurtarma ${kisa}`)});
    insert into public.subscriptions (organization_id, plan_id, status) values (${o}, 'profesyonel', 'active');
    insert into public.customers (organization_id, full_name, phone) select ${o}, 'Kurgusal Kişi ' || i, '0532000' || lpad(i::text, 4, '0') from generate_series(1, 12) i;
    insert into public.leads (organization_id, customer_id, status, source) select organization_id, id, 'new', 'manual' from public.customers where organization_id = ${o};
    insert into public.properties (organization_id, title, listing_type, category, property_type_id, price) select ${o}, 'Kurgusal ilan ' || i, 'sale', t.category, t.id, 1000000 + i from generate_series(1, 8) i, (select id, category from public.property_types order by id limit 1) t;`);
  return kimlik;
}

try {
  console.log('== İki kurgusal ofis');
  const A = ofisKur('bir');
  const B = ofisKur('iki');
  const katalog = await katalogOku({ DB_URL });
  const kapsam = kapsamBelirle(katalog);
  if (kapsam.bilinmeyen.length) throw new Dur(`sınıflandırılmamış tablo: ${kapsam.bilinmeyen.join(', ')}`);

  console.log('== Yedek alınıyor ve ayrı veritabanına yükleniyor');
  const damga = `kurtarma${ek}`;
  const sonuc = path.join(klasor, 'sonuc');
  kos('backup-db.sh', [], { SUPABASE_DB_URL: DB_URL, OUT_DIR: klasor, STAMP: damga });
  let tatbikat = '';
  try {
    tatbikat = kos('restore-drill.sh', [klasor, damga], { ADMIN_DB_URL: DRILL_URL, KEEP_DB: '1', DRILL_RESULT: sonuc });
  } catch (e) {
    tatbikat = String(e.stdout ?? ''); // geçici veritabanının adı yine okunur ki sonunda silinsin
  }
  gecici = /drop database "(karay_restore_drill_\w+)"/.exec(tatbikat)?.[1] ?? null;
  kosul(gecici && /^BUTUNLUK=TAMAM$/m.test(readFileSync(sonuc, 'utf8')), 'yedek geçici veritabanına eksiksiz yüklendi');
  const YEDEK = DRILL_URL.replace(/\/[^/]+$/, `/${gecici}`);

  console.log('== Birinci ofisin kayıtları siliniyor, ikinci ofis çalışmayı sürdürüyor');
  sql(DRILL_URL, `begin; set local session_replication_role = replica; ${['leads', 'properties', 'customers'].map((t) => `delete from public.${t} where organization_id = ${metin(A)};`).join(' ')} commit;`);
  sql(DB_URL, `insert into public.customers (organization_id, full_name, phone) values (${metin(B)}, 'Yedekten Sonra Gelen', '05329998877');`);
  kosul(say(DB_URL, `select count(*) from public.customers where organization_id = ${metin(A)}`) === 0, 'birinci ofisin müşterisi kalmadı');
  const bOnce = parmakIzi(DB_URL, kapsam, B);

  console.log('== Yalnız birinci ofisin eksik satırları geri getiriliyor');
  const gelen = geriGetir(YEDEK, DB_URL, DRILL_URL, kapsam, A);
  console.log(`  geri gelen satır: ${Object.entries(gelen).map(([t, n]) => `${t} ${n}`).join(', ')}`);
  kosul(gelen.customers === 12 && gelen.leads === 12 && gelen.properties === 8, 'silinen 12 müşteri, 12 talep ve 8 ilan döndü', gelen);
  const eksik = eksikler(YEDEK, DB_URL, kapsam, A);
  kosul(!Object.keys(eksik).length, 'birinci ofisin yedekteki her satırı birebir yerinde', eksik);
  const kopuk = kopukBaglar(DRILL_URL, katalog, kapsam, A);
  kosul(!Object.keys(kopuk).length, 'kopuk bağ yok', kopuk);
  const bSonra = parmakIzi(DB_URL, kapsam, B);
  const degisen = Object.keys(bOnce).filter((t) => bOnce[t] !== bSonra[t]);
  kosul(!degisen.length, `ikinci ofisin ${Object.keys(bOnce).length} tablosu aynı kaldı`, degisen);
  const ikinci = geriGetir(YEDEK, DB_URL, DRILL_URL, kapsam, A);
  kosul(!Object.keys(ikinci).length, 'ikinci kez çalıştırılınca hiçbir satır eklenmedi', ikinci);
  console.log('TAMAM: tek ofis kurtarma provası başarılı');
} catch (e) {
  kod = 1;
  console.error(`✗ ${e instanceof Dur ? e.message : e.stderr || e.message}`);
} finally {
  if (gecici) sql(DRILL_URL, `drop database if exists "${gecici}" with (force);`);
  if (ofisler.length) sql(DB_URL, ofisSilSql(ofisler));
  rmSync(klasor, { recursive: true, force: true });
}
process.exit(kod);
