#!/usr/bin/env node
/**
 * Ofisin Excel / CSV dosyasındaki ilan ve müşterileri aktarır. Kılavuz: docs/EXCEL_AKTARMA.md
 *
 *   npm run excel:aktar -- --dosya=ofis.xlsx --kisa-ad=<kısa ad> --kimlik=<ofis kimliği>          (kuru çalışma: hiçbir şey yazmaz)
 *   npm run excel:aktar -- … --yaz                                                                (yazar)
 *   npm run excel:aktar -- --geri-al=<işlem dosyası> --kisa-ad=… --kimlik=… [--yaz]               (aktarımı geri alır)
 *
 * Her şey tek veritabanı işlemindedir (psql, DB_URL): okuma, denetim, yazma ve doğrulama aynı işlemde yapılır, hata olursa hiçbir satır
 * kalmaz. Kota ve abonelik denetimi veritabanı tetikleyicilerinde de aynen çalışır. İlan yalnız taslak yazılır.
 * Çıkış kodu: 0 tamam · 1 beklenmeyen hata · 2 durduruldu, hiçbir şey yazılmadı · 3 kuru çalışmada düzeltilecek satır var
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, realpathSync, renameSync, statSync, writeSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { csvOku, Dur, SINIR, xlsxOku } from './excel-oku.mjs';

const KOK = fileURLToPath(new URL('../', import.meta.url));
/** Uygulamanın "@/…" adları (tsconfig paths): kurallar uygulamanın kendi şemalarını kullanır */
registerHooks({
  resolve: (ad, baglam, sonraki) => sonraki(ad.startsWith('@/') ? pathToFileURL(path.join(KOK, 'src', `${ad.slice(2)}.ts`)).href : ad, baglam),
});

const BICIM = 'karays-excel-aktarim/1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ------------------------------------------------------------------ Bayraklar ve hedef

const TANIM = { dosya: 1, ilanlar: 1, musteriler: 1, 'geri-al': 1, 'kisa-ad': 1, kimlik: 1, cikti: 1, 'canli-onay': 1, yaz: 0, 'hatalilari-atla': 0, 'mahallesiz-kabul': 0 };
export function bayraklar(args) {
  const b = {};
  for (const a of args) {
    const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(a);
    if (!m || !Object.hasOwn(TANIM, m[1])) throw new Dur(`tanınmayan bayrak: ${a}`);
    if (Object.hasOwn(b, m[1])) throw new Dur(`--${m[1]} iki kez yazılmış`);
    if (TANIM[m[1]] ? !m[2] : m[2] !== undefined) throw new Dur(TANIM[m[1]] ? `--${m[1]}=<değer> biçiminde yazılmalı` : `--${m[1]} değer almaz`);
    b[m[1]] = m[2] ?? true;
  }
  if (!b['kisa-ad'] || !b.kimlik) throw new Dur('--kisa-ad=<kısa ad> ve --kimlik=<ofis kimliği> birlikte gerekli');
  if (!UUID.test(b.kimlik)) throw new Dur('kimlik biçimi geçersiz (küçük harfli UUID)');
  const kaynak = ['dosya', 'ilanlar', 'musteriler'].filter((k) => b[k]);
  if (b['geri-al'] ? kaynak.length || b['hatalilari-atla'] || b['mahallesiz-kabul'] : !kaynak.length || (b.dosya && kaynak.length > 1)) {
    throw new Dur('kaynak olarak yalnız biri: --dosya=<.xlsx>, ya da --ilanlar=<.csv> ve/veya --musteriler=<.csv>, ya da --geri-al=<işlem dosyası>');
  }
  return b;
}

const yerelMi = (host) => host === '127.0.0.1' || host === 'localhost';
/**
 * Bağlantıdan önceki koruma; sorun yoksa null. Yalnız depodaki yerel yığınların bilinen veritabanı adresi yerel sayılır (yerel bir
 * kapıya canlı veritabanı tünellenmiş olabilir). Uzak hedefte DB_URL ile NEXT_PUBLIC_SUPABASE_URL aynı projeyi göstermeli ve ana
 * makine adı --canli-onay ile tam yazılmalıdır. Kayıtlar yalnız DB_URL üzerinden okunup yazılır; API kullanılmaz.
 */
export function hedefReddi(env, onay) {
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'DB_URL']) if (!env[k]) return `${k} tanımlı değil`;
  let url, vt;
  try {
    url = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
    vt = new URL(env.DB_URL);
  } catch {
    return 'NEXT_PUBLIC_SUPABASE_URL ya da DB_URL okunamadı';
  }
  if (!/^postgres(ql)?:$/.test(vt.protocol)) return 'DB_URL postgresql:// ile başlamalı';
  if (yerelMi(url.hostname) !== yerelMi(vt.hostname)) return 'DB_URL ile NEXT_PUBLIC_SUPABASE_URL ayrı yerleri gösteriyor (biri yerel, öteki değil)';
  if (yerelMi(vt.hostname)) {
    const bilinen = ['54322', '55322'].includes(vt.port) && vt.username === 'postgres' && vt.password === 'postgres' && vt.pathname === '/postgres' && !vt.search;
    return bilinen ? null : 'DB_URL yerel, ama bilinen yerel kurulum adresi değil; tünel üzerinden çalışılmaz';
  }
  const proje = url.hostname.split('.')[0];
  if (url.protocol !== 'https:') return 'yerel olmayan adres https olmalı';
  if (vt.hostname !== `db.${url.hostname}` && decodeURIComponent(vt.username) !== `postgres.${proje}`) return 'DB_URL ile NEXT_PUBLIC_SUPABASE_URL ayrı projeleri gösteriyor';
  const ssl = vt.searchParams.get('sslmode');
  if ([...vt.searchParams.keys()].some((k) => k !== 'sslmode') || (ssl && !['require', 'verify-ca', 'verify-full'].includes(ssl))) return 'DB_URL seçeneklerinden yalnız sslmode (require, verify-ca, verify-full) kullanılabilir';
  if (onay !== url.host) return `hedef yerel kurulum değil. Doğru proje olduğundan eminseniz ekleyin: --canli-onay=${url.host}`;
  return null;
}

/** Hata metninden bağlantı bilgisi temizlenir */
export const gizle = (yazi, env = process.env) =>
  [env.DB_URL, env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean).reduce((t, x) => t.replaceAll(x, '<gizlendi>'), String(yazi).replace(/postgres(ql)?:\/\/\S+/g, '<bağlantı>').replace(/(server at |host name |host |user |role |database )"[^"]*"/g, '$1"<gizlendi>"').replace(/\(\d+\.\d+\.\d+\.\d+\)/g, '(<gizlendi>)'));

// ------------------------------------------------------------------ Veritabanı

const VT_HATASI = {
  plan_limit_properties: 'paketin ilan sınırı doldu',
  site_only_mode: 'ofis yalnız site ve ilan kipinde; müşteri ve açık adres yazılamaz',
  subscription_restricted: 'ofisin aboneliği yeni kayda kapalı',
  plan_feature: 'ofisin paketi bu kayıt türüne kapalı',
  assignee_not_member: 'sorumlu danışman artık etkin değil',
  'lock timeout': 'ofisin kayıtları başka bir işlemde; biraz sonra yeniden deneyin',
};

/** Tek psql oturumu. Komut hata verirse psql kapanır, açık işlem geri alınır. Bu süreç ölürse de (girdi kapanır) işlem geri alınır. */
class Oturum {
  constructor(env) {
    const u = new URL(env.DB_URL);
    this.env = env;
    this.p = spawn('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse'], {
      // Parola komut satırında görünmesin diye ortamdan verilir
      env: {
        PATH: env.PATH, HOME: env.HOME, PGCLIENTENCODING: 'UTF8', PGCONNECT_TIMEOUT: '15', PGAPPNAME: 'karays-excel-aktar',
        PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: decodeURIComponent(u.pathname.slice(1)) || 'postgres',
        ...(yerelMi(u.hostname) ? {} : { PGSSLMODE: u.searchParams.get('sslmode') ?? 'require' }),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.hata = '';
    this.kapandi = new Promise((r) => {
      this.p.on('error', (e) => r(e.code === 'ENOENT' ? 'psql bulunamadı (PostgreSQL istemcisi kurulu olmalı)' : e.message));
      this.p.on('close', (kod) => r(this.hata.trim() || (kod ? `psql ${kod} ile bitti` : 'bağlantı kapandı')));
    });
    this.p.stderr.setEncoding('utf8').on('data', (d) => (this.hata += d));
    this.p.stdin.on('error', () => {});
    this.satirlar = createInterface({ input: this.p.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  }
  /** Komutu çalıştırır, satırlarını döner. Dönmüşse komut sunucuda başarıyla bitmiştir. */
  async calistir(sql) {
    const im = `--bitti-${randomBytes(9).toString('hex')}`;
    this.p.stdin.write(`${sql}\n\\echo ${im}\n`);
    const out = [];
    for (;;) {
      const { value, done } = await this.satirlar.next();
      if (done) {
        const neden = await this.kapandi;
        const bilinen = Object.keys(VT_HATASI).find((k) => neden.includes(k));
        throw new Dur(`veritabanı: ${bilinen ? VT_HATASI[bilinen] : gizle(neden, this.env)}`);
      }
      if (value === im) return out;
      if (value) out.push(value);
    }
  }
  json = async (sql) => JSON.parse((await this.calistir(sql)).join('') || 'null');
  kapat() {
    this.p.stdin.end();
    return this.kapandi;
  }
}

const metin = (x) => `'${String(x).replaceAll("'", "''")}'`;
/** Veri SQL metnine base64 olarak girer: tırnak ve ters bölü yorumlanmaz */
const veri = (x) => `convert_from(decode('${Buffer.from(JSON.stringify(x)).toString('base64')}', 'base64'), 'UTF8')::jsonb`;
/** Özetler iki çalışmada aynı metinden hesaplansın diye gösterim sabittir. Satır güvenliği yüzünden eksik okuma hata olur. */
const AYAR = "set local row_security = off; set local statement_timeout = '5min'; set local lock_timeout = '10s'; set local timezone = 'UTC'; set local datestyle = 'ISO, MDY'; set local extra_float_digits = 1; set local search_path = '';";

/** İşlemi açar, ofisi doğrular. Yazarken aynı ofise ikinci bir aktarım aynı anda çalışamaz. */
async function basla(vt, b, yaz) {
  await vt.calistir(`begin ${yaz ? '' : 'isolation level repeatable read read only'}; ${AYAR}`);
  if (yaz) await vt.calistir(`do $$ begin perform pg_advisory_xact_lock(hashtextextended('karays.excel:${b.kimlik}', 0)); end $$;`);
  const ofis = await vt.json(`select to_json(o) from (select id, slug, name, status from public.organizations where id = ${metin(b.kimlik)}) o;`);
  if (!ofis || ofis.slug !== b['kisa-ad']) throw new Dur('kısa ad ile kimlik aynı ofisi göstermiyor');
  return ofis;
}

async function durumOku(vt, ofis) {
  const o = metin(ofis.id);
  const liste = (sql) => `(select coalesce(json_agg(x), '[]') from (${sql}) x)`;
  return {
    ofis,
    ...(await vt.json(`select json_build_object(
      'paket', json_build_object('sinir', (select p.max_properties from public.org_plan(${o}) p limit 1), 'kullanilan', (select count(*) from public.properties where organization_id = ${o} and deleted_at is null)),
      'yazabilir', (select e.can_write from public.org_entitlement_core(${o}) e),
      'yalnizSiteIlan', exists (select 1 from public.org_feature_grants g where g.organization_id = ${o} and g.feature_key = 'org.site_only' and g.enabled and (g.expires_at is null or g.expires_at > now())),
      'musteriHakki', public.org_has_feature_core(${o}, 'crm.customers'),
      'konumGosterimi', coalesce((select default_location_precision::text from public.organization_settings where organization_id = ${o}), 'approximate'),
      'tipler', ${liste('select id, slug, name, category from public.property_types')},
      'iller', ${liste('select id, slug, name from public.cities')},
      'ilceler', ${liste('select id, city_id, slug, name from public.districts')},
      'mahalleler', ${liste('select * from public.neighborhoods')},
      'semtler', (select coalesce((select json_agg(x.j::json) from xmltable('/table/row' passing query_to_xml(case when to_regclass('public.neighborhood_aliases') is null then 'select null as j where false' else 'select row_to_json(a) as j from (select neighborhood_id, slug from public.neighborhood_aliases) a' end, false, false, '') columns j text path 'j') x), '[]')),
      'uyeler', ${liste(`select m.user_id as id, p.full_name as ad from public.organization_members m join public.profiles p on p.id = m.user_id where m.organization_id = ${o} and m.status = 'active'`)},
      'ilanlar', ${liste(`select id, deleted_at is not null as silinmis from public.properties where organization_id = ${o}`)},
      'musteriler', ${liste(`select id, phone_key as telefon, email as eposta, deleted_at is not null as silinmis from public.customers where organization_id = ${o}`)},
      'kisiselVeriSilinen', (select coalesce(json_agg(subject_id), '[]') from public.privacy_erasure_ledger where organization_id = ${o} and subject_type = 'customer')
    );`)),
  };
}

/**
 * Kaydın ve ona yabancı anahtarla bağlı bütün satırların (fiyat geçmişi, adres, fotoğraf, talep, görev…) özeti. Tablolar şemadan
 * bulunur. Kayıt düzenlenmiş ya da ona herhangi bir şey bağlanmışsa özet değişir ve geri alma o kayda dokunmaz.
 */
async function ozetler(vt, tablo, idler, ofis) {
  if (!idler.length) return new Map();
  const baglar = await vt.json(`select coalesce(json_agg(x order by x.t, x.k), '[]') from (
    select k.conrelid::regclass::text as t, k.conname as k,
           (select string_agg(format('c.%I = t.%I', a.attname, h.attname), ' and ' order by n.o) from unnest(k.conkey, k.confkey) with ordinality n (c, p, o)
              join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = n.c join pg_catalog.pg_attribute h on h.attrelid = k.confrelid and h.attnum = n.p) as kosul
      from pg_catalog.pg_constraint k where k.contype = 'f' and k.conparentid = 0 and k.confrelid = 'public.${tablo}'::regclass) x;`);
  const parcalar = baglar.map((b) => `coalesce((select string_agg(to_jsonb(c)::text, ',' order by to_jsonb(c)::text) from ${b.t} c where ${b.kosul}), '')`);
  const satirlar = await vt.json(`select coalesce(json_agg(x), '[]') from (
    select t.id, md5(concat_ws('|', to_jsonb(t)::text, ${parcalar.join(', ')})) as ozet from public.${tablo} t
     where t.organization_id = ${metin(ofis)} and t.id in (select x::uuid from jsonb_array_elements_text(${veri(idler)}) x)) x;`);
  return new Map(satirlar.map((s) => [s.id, s.ozet]));
}

// ------------------------------------------------------------------ Dosyalar

/** Rapor ve işlem dosyası ofisin verisiyle ilgilidir: deponun içine yazılmaz, yalnız sahibi okuyabilir, var olanın üzerine yazılmaz */
function ciktiKlasoru(b) {
  const istenen = path.resolve(b.cikti ?? path.dirname(b.dosya ?? b.ilanlar ?? b.musteriler ?? b['geri-al']));
  if (!existsSync(istenen) || !statSync(istenen).isDirectory()) throw new Dur('çıktı klasörü yok');
  const k = realpathSync(istenen);
  const depo = path.resolve(realpathSync(KOK), '..');
  if (k === depo || k.startsWith(depo + path.sep)) throw new Dur('çıktı klasörü deponun içinde; ofis dosyaları depoda durmamalı. --cikti=<başka klasör> verin');
  return k;
}
function dosyaYaz(yol, icerik) {
  const f = openSync(yol, 'wx', 0o600);
  try {
    writeSync(f, icerik);
    fsyncSync(f);
  } finally {
    closeSync(f);
  }
}
function dosyaOku(yol) {
  if (!existsSync(yol) || !statSync(yol).isFile()) throw new Dur(`dosya bulunamadı: ${yol}`);
  if (statSync(yol).size > SINIR.dosya) throw new Dur(`dosya çok büyük (en fazla ${SINIR.dosya >> 20} MB)`);
  return readFileSync(yol);
}
const damga = () => `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${randomBytes(2).toString('hex')}`;

async function raporYaz(yol, satirlar) {
  const { toCsv } = await import('../src/modules/export/csv.ts');
  const sutun = [['sayfa', 'Sayfa'], ['satir', 'Satır'], ['sonuc', 'Sonuç'], ['portfoy', 'Portföy No'], ['sutun', 'Sütun'], ['aciklama', 'Açıklama']];
  dosyaYaz(yol, toCsv(sutun.map(([key, label]) => ({ key, label })), satirlar));
}
function listele(satirlar, n = 40) {
  for (const s of satirlar.slice(0, n)) console.info(`  ${s.sayfa}${s.satir ? ` ${s.satir}. satır` : ''} · ${s.sonuc}${s.portfoy ? ` · ${s.portfoy}` : ''}${s.sutun ? ` · ${s.sutun}` : ''}: ${s.aciklama}`);
  if (satirlar.length > n) console.info(`  … ${satirlar.length - n} satır daha raporda`);
}

async function kaynakOku(b, SAYFALAR) {
  if (!b.dosya) return { ilan: b.ilanlar && csvOku(dosyaOku(b.ilanlar)), musteri: b.musteriler && csvOku(dosyaOku(b.musteriler)) };
  if (!/\.xlsx$/i.test(b.dosya)) throw new Dur('--dosya yalnız .xlsx olur; CSV için --ilanlar ve --musteriler kullanın');
  const { slugify } = await import('../src/lib/slug.ts');
  const sayfalar = xlsxOku(dosyaOku(b.dosya));
  const out = {};
  for (const [k, { ad }] of Object.entries(SAYFALAR)) {
    const bulunan = sayfalar.filter((s) => slugify(s.ad) === slugify(ad));
    if (bulunan.length > 1) throw new Dur(`"${ad}" sayfası birden çok`);
    if (bulunan[0]) out[k] = bulunan[0].satirlar();
  }
  if (!out.ilan && !out.musteri) throw new Dur('dosyada "İlanlar" ya da "Müşteriler" adlı sayfa yok');
  return out;
}

// ------------------------------------------------------------------ Aktarım

const KOLON = {
  ilan: 'id uuid, title text, description text, listing_type public.listing_type, property_type_id int, category public.property_category, price numeric, currency public.currency_code, city_id int, district_id int, neighborhood_id int, gross_m2 int, net_m2 int, room_count int, living_room_count int, building_age int, floor text, total_floors int, address text',
  musteri: 'id uuid, full_name text, phone text, phone2 text, email text, notes text, area text, customer_type text, assigned_to uuid, created_at timestamptz, kvkk_consent_at timestamptz, marketing_consent_at timestamptz',
};
const kaynakSql = (tur, kayitlar) => `(select e.sira, x.* from jsonb_array_elements(${veri(kayitlar)}) with ordinality e (v, sira), jsonb_to_record(e.v) x (${KOLON[tur]})) s`;

async function kayitlariYaz(vt, ofis, durumu, ilanlar, musteriler) {
  const o = metin(ofis.id);
  if (ilanlar.length) {
    const ortak = 'title, description, listing_type, property_type_id, category, price, currency, city_id, district_id, neighborhood_id, gross_m2, net_m2, room_count, living_room_count, building_age, floor, total_floors';
    // Durum burada sabittir: aktarım hiçbir zaman yayınlamaz. Adres ve ilan numarasını veritabanı üretir.
    await vt.calistir(`insert into public.properties (id, organization_id, status, slug, reference_no, location_precision, ${ortak}) select id, ${o}, 'draft', '', '', ${metin(durumu.konumGosterimi)}, ${ortak} from ${kaynakSql('ilan', ilanlar)} order by sira;`);
    await vt.calistir(`insert into public.property_locations (property_id, organization_id, address, precision) select id, ${o}, address, ${metin(durumu.konumGosterimi)} from ${kaynakSql('ilan', ilanlar)} where address is not null;`);
  }
  if (musteriler.length) {
    await vt.calistir(`insert into public.customers (id, organization_id, source, full_name, phone, email, notes, area, customer_type, assigned_to, created_at, kvkk_consent_at, marketing_consent_at) select id, ${o}, 'manual', full_name, phone, email, notes, area, customer_type, assigned_to, coalesce(created_at, now()), kvkk_consent_at, marketing_consent_at from ${kaynakSql('musteri', musteriler)} order by sira;`);
    await vt.calistir(`insert into public.customer_contacts (organization_id, customer_id, kind, value) select ${o}, id, 'phone', phone2 from ${kaynakSql('musteri', musteriler)} where phone2 is not null;`);
  }
  // Commit anına bırakılmış kısıtlar şimdi denetlenir; sonra yazılan, istenenle karşılaştırılır
  const kimlik = (l) => `(select x::uuid from jsonb_array_elements_text(${veri(l.map((k) => k.id))}) x)`;
  await vt.calistir('set constraints all immediate;');
  const s = await vt.json(`select json_build_object(
    'taslak', (select count(*) from public.properties where organization_id = ${o} and id in ${kimlik(ilanlar)} and status = 'draft' and published_at is null),
    'musteri', (select count(*) from public.customers where organization_id = ${o} and id in ${kimlik(musteriler)}),
    'kvkk', (select count(*) from public.customers where id in ${kimlik(musteriler)} and kvkk_consent_at is not null),
    'pazarlama', (select count(*) from public.customers where id in ${kimlik(musteriler)} and marketing_consent_at is not null));`);
  const beklenen = { taslak: ilanlar.length, musteri: musteriler.length, kvkk: musteriler.filter((m) => m.kvkk_consent_at).length, pazarlama: musteriler.filter((m) => m.marketing_consent_at).length };
  if (Object.keys(beklenen).some((k) => s[k] !== beklenen[k])) throw new Dur('yazılan kayıtlar beklenenle aynı değil; hiçbir şey yazılmadı');
}

/** Commit yanıtı gelmezse sonuç bilinmez; "yazılmadı" denmez */
async function onayla(vt, belirsiz) {
  try {
    await vt.calistir('commit;');
  } catch (e) {
    throw new Error(`${e.message}\n${belirsiz}`);
  }
}

async function aktar(b, vt) {
  const { planla, raporSatirlari, SAYFALAR, SONUC } = await import('./excel-kurallar.mjs');
  const klasor = ciktiKlasoru(b);
  const kaynak = await kaynakOku(b, SAYFALAR);
  const ofis = await basla(vt, b, b.yaz);
  const durumu = await durumOku(vt, ofis);
  const plan = planla(kaynak, durumu, { mahallesizKabul: Boolean(b['mahallesiz-kabul']), simdi: new Date() });
  const { ilan, musteri } = plan.sayilar;
  const etiket = `${ofis.slug}-${damga()}`;
  const rapor = path.join(klasor, `aktarim-raporu-${etiket}.csv`);
  const satirlar = raporSatirlari(plan);
  await raporYaz(rapor, satirlar);

  console.info(`Ofis: ${ofis.name} (${ofis.slug})`);
  for (const [ad, s, okunan] of [['İlan', ilan, kaynak.ilan], ['Müşteri', musteri, kaynak.musteri]]) if (okunan) console.info(`${ad}: ${Object.entries(SONUC).map(([k, e]) => `${e.toLocaleLowerCase('tr-TR')} ${s[k]}`).join(' · ')}`);
  const { sinir, kullanilan } = durumu.paket;
  console.info(`Paket: ${kullanilan} ilan var, sınır ${sinir ?? 'yok'}; dosyadaki yeni ilanlarla ${kullanilan + ilan.yeni + ilan.sinir}`);
  for (const n of plan.notlar) console.info(`Not: ${n}`);
  listele(satirlar);
  console.info(`Rapor: ${rapor}`);

  const hatali = ilan.hata + musteri.hata;
  const engel = [];
  if (ofis.status !== 'active') engel.push('ofis etkin değil');
  if (durumu.yazabilir === false) engel.push(VT_HATASI.subscription_restricted);
  // Kip: müşteri sayfası hiç alınmaz (sessizce atlanmaz), ilan sayfasında açık adres sütunu boş olmalı
  const adresli = plan.satirlar.filter((s) => s.sayfa === 'ilan' && s.sonuc === 'yeni' && s.kayit.address).length;
  if (durumu.yalnizSiteIlan && plan.satirlar.some((s) => s.sayfa === 'musteri')) engel.push('ofis yalnız site ve ilan kipinde: müşteri aktarılamaz, müşteri satırlarını dosyadan çıkarın');
  if (durumu.yalnizSiteIlan && adresli) engel.push(`ofis yalnız site ve ilan kipinde: açık adres kaydedilmez, ${adresli} ilanda sütunu boşaltın`);
  if (!durumu.yalnizSiteIlan && musteri.yeni && !durumu.musteriHakki) engel.push('ofisin paketinde müşteri kaydı yok');
  if (ilan.sinir) engel.push(`paketin ilan sınırı aşılıyor: ${ilan.sinir} ilana yer yok. Paketi yükseltin ya da dosyadan ilan çıkarın`);
  if (hatali && !b['hatalilari-atla']) engel.push(`${hatali} hatalı satır var. Dosyayı düzeltin ya da yalnız sağlam satırları yazmak için --hatalilari-atla ekleyin`);
  if (!b.yaz) {
    await vt.calistir('rollback;');
    console.info(`\nKURU ÇALIŞMA: hiçbir şey yazılmadı.${engel.length ? ` Bu hâliyle yazılamaz: ${engel.join('; ')}.` : ' Yazmak için aynı komuta --yaz ekleyin.'}`);
    return engel.length ? 3 : 0;
  }
  if (engel.length) throw new Dur(`${engel.join('; ')}; hiçbir şey yazılmadı`);
  const yeni = (sayfa) => plan.satirlar.filter((s) => s.sayfa === sayfa && s.sonuc === 'yeni');
  const [yi, ym] = [yeni('ilan'), yeni('musteri')];
  if (!yi.length && !ym.length) {
    await vt.calistir('rollback;');
    console.info('\nYeni kayıt yok: 0 ilan, 0 müşteri yazıldı.');
    return 0;
  }
  await kayitlariYaz(vt, ofis, durumu, yi.map((s) => s.kayit), ym.map((s) => s.kayit));
  const izle = async (tablo, liste) => {
    const oz = await ozetler(vt, tablo, liste.map((s) => s.kayit.id), ofis.id);
    return liste.map((s) => ({ id: s.kayit.id, satir: s.no, ...(s.portfoy ? { portfoy: s.portfoy } : {}), ozet: oz.get(s.kayit.id) }));
  };
  const islem = { bicim: BICIM, ofis: { id: ofis.id, slug: ofis.slug }, zaman: new Date().toISOString(), ilanlar: await izle('properties', yi), musteriler: await izle('customers', ym) };
  // İşlem dosyası commit'ten ÖNCE diske iner: kayıtlar yazılıp dosyası olmayan bir an yoktur. Yarıda kalırsa adı ".onaysiz" kalır.
  const yol = path.join(klasor, `aktarim-islem-${etiket}.json`);
  dosyaYaz(`${yol}.onaysiz`, `${JSON.stringify(islem, null, 1)}\n`);
  await onayla(vt, `Yazmanın bitip bitmediği bilinmiyor. Kuru çalışmayla bakın; kayıtlar yazılmışsa geri alma dosyası: ${yol}.onaysiz`);
  renameSync(`${yol}.onaysiz`, yol);
  console.info(`\n✓ ${yi.length} ilan (taslak) ve ${ym.length} müşteri yazıldı.\nİşlem dosyası (geri almak için saklayın): ${yol}`);
  return 0;
}

// ------------------------------------------------------------------ Geri alma

function islemOku(b) {
  let i;
  try {
    i = JSON.parse(dosyaOku(b['geri-al']).toString('utf8'));
  } catch (e) {
    if (e instanceof Dur) throw e;
    throw new Dur('işlem dosyası okunamadı');
  }
  const saglam = (l) => Array.isArray(l) && l.every((x) => UUID.test(x?.id) && /^[0-9a-f]{32}$/.test(x.ozet) && Number.isInteger(x.satir));
  if (i?.bicim !== BICIM || !saglam(i.ilanlar) || !saglam(i.musteriler)) throw new Dur('işlem dosyası bu betiğin dosyası değil ya da bozuk');
  if (i.ofis?.id !== b.kimlik) throw new Dur('işlem dosyası başka bir ofisin');
  return i;
}

async function geriAl(b, vt) {
  const islem = islemOku(b);
  const klasor = ciktiKlasoru(b);
  const ofis = await basla(vt, b, b.yaz);
  const satirlar = [];
  const say = {};
  for (const [tablo, sayfa, liste] of [['properties', 'İlanlar', islem.ilanlar], ['customers', 'Müşteriler', islem.musteriler]]) {
    const idler = liste.map((x) => x.id);
    // Kilit: özet alındıktan sonra bu kayıtlar düzenlenemez, onlara yeni kayıt bağlanamaz
    if (b.yaz) await vt.calistir(`do $$ begin perform 1 from public.${tablo} where organization_id = ${metin(ofis.id)} and id in (select x::uuid from jsonb_array_elements_text(${veri(idler)}) x) order by id for update; end $$;`);
    const simdiki = await ozetler(vt, tablo, idler, ofis.id);
    const sil = liste.filter((x) => simdiki.get(x.id) === x.ozet).map((x) => x.id);
    say[tablo] = { sil: sil.length, degismis: 0, yok: 0 };
    for (const x of liste) {
      if (simdiki.get(x.id) === x.ozet) continue;
      const yok = !simdiki.has(x.id);
      say[tablo][yok ? 'yok' : 'degismis']++;
      satirlar.push({ sayfa, satir: x.satir, sonuc: yok ? 'Zaten yok' : 'Bırakıldı', portfoy: x.portfoy ?? '', sutun: '', aciklama: yok ? 'kayıt daha önce silinmiş' : `aktarımdan sonra değişmiş ya da ona kayıt bağlanmış (${x.id})` });
    }
    if (b.yaz && sil.length) {
      const n = await vt.json(`with s as (delete from public.${tablo} where organization_id = ${metin(ofis.id)} and id in (select x::uuid from jsonb_array_elements_text(${veri(sil)}) x) returning 1) select count(*) from s;`);
      if (n !== sil.length) throw new Dur('silinen kayıt sayısı beklenenle aynı değil; hiçbir şey silinmedi');
    }
  }
  console.info(`Ofis: ${ofis.name} (${ofis.slug}) · aktarım: ${islem.zaman}`);
  for (const [t, ad] of [['properties', 'İlan'], ['customers', 'Müşteri']]) console.info(`${ad}: ${b.yaz ? 'silinen' : 'silinecek'} ${say[t].sil} · değiştiği için bırakılan ${say[t].degismis} · zaten olmayan ${say[t].yok}`);
  listele(satirlar);
  if (satirlar.length) {
    const rapor = path.join(klasor, `geri-alma-raporu-${ofis.slug}-${damga()}.csv`);
    await raporYaz(rapor, satirlar);
    console.info(`Rapor: ${rapor}`);
  }
  if (!b.yaz) {
    await vt.calistir('rollback;');
    console.info('\nKURU ÇALIŞMA: hiçbir şey silinmedi. Silmek için aynı komuta --yaz ekleyin.');
    return 0;
  }
  await onayla(vt, 'Geri almanın bitip bitmediği bilinmiyor; aynı komutu yeniden çalıştırmak güvenlidir.');
  console.info('\n✓ Geri alma bitti.');
  return 0;
}

export async function ana(args, env = process.env) {
  const b = bayraklar(args);
  const red = hedefReddi(env, b['canli-onay']);
  if (red) throw new Dur(red);
  console.info(`Hedef: ${new URL(env.NEXT_PUBLIC_SUPABASE_URL).host}`);
  const vt = new Oturum(env);
  try {
    return await (b['geri-al'] ? geriAl : aktar)(b, vt);
  } finally {
    await vt.kapat();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = await ana(process.argv.slice(2));
  } catch (e) {
    console.error(`✗ ${gizle(e instanceof Dur ? e.message : (e.stack ?? e))}`);
    process.exitCode = e instanceof Dur ? 2 : 1;
  }
}
