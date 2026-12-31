/**
 * Ofis teslim (ofis-teslim.mjs), ofis silme (ofis-sil.mjs) ve çalışan silme (calisan-sil.mjs) betiklerinin ortak kuralları.
 *
 * Tablo listesi elle tutulmaz: ofise ait tablolar her çalışmada veritabanı şemasından bulunur (organization_id / org_id sütunu,
 * organizations'a yabancı anahtar ya da bunlara dolaylı bağ). Ofisle ilgisi olmadığı bilinen tablolar GENEL_TABLOLAR'dadır; ikisine
 * de girmeyen tablo sessiz geçilmez, betikler durur. Testler: tests/unit/ofis-teslim.test.mjs, tests/security/ofis-teslim.test.mjs
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { demoRefusal } from './demo-guard.mjs';

export const PAKET_BICIMI = 'karays-ofis-teslim/1';
export const TAZELIK_SAAT = 24;
/** Silinen medya satırlarının dosya kuyruğu: ofisle birlikte silinmez, dosyalar gidince betik temizler (gece görevinin güvencesi) */
export const DOSYA_KUYRUGU = 'media_file_queue';

/** Ofis verisi taşımayan tablolar ve ne oldukları. Yeni bir tablo buraya ancak ofisle ilgisi olmadığı görülünce eklenir. */
export const GENEL_TABLOLAR = {
  cities: 'il listesi',
  districts: 'ilçe listesi',
  neighborhoods: 'mahalle listesi',
  property_types: 'emlak tipi listesi',
  features: 'donanım listesi',
  plans: 'paketler',
  plan_features: 'paket hakları',
  plan_provider_refs: 'paketlerin ödeme sağlayıcısı karşılıkları',
  feature_catalog: 'hak kataloğu',
  role_permissions: 'rol yetkileri',
  release_flags: 'yayın bayrakları',
  design_family_settings: 'tasarım kataloğu ayarı',
  platform_settings: 'platform ayarları',
  platform_leads: 'platformun kendi başvuruları',
  payment_unmatched_events: 'ofisle eşleşmemiş ödeme bildirimleri',
  collection_rate: 'hız sınırı sayaçları',
  location_data_log: 'konum verisi günlüğü',
  neighborhood_points_log: 'mahalle noktalarının geri dönüş kaydı',
  neighborhood_points_listing_log: 'ilçe merkezine alınan ilanların geri dönüş kaydı',
  neighborhood_aliases: 'semt adları',
  location_nationwide_log: 'Türkiye geneli mahalle listesi günlüğü',
  media_overwrite_window: 'bakım penceresi',
  media_stray_cursor: 'temizlik görevinin imleci',
};
const HESAP_TABLOSU = 'profiles';
/** Supabase'in kendi şemaları (hesaplar ve depo ayrıca ele alınır) */
export const SISTEM_SEMALARI = ['auth', 'storage', 'realtime', '_realtime', 'vault', 'supabase_functions', 'supabase_migrations', 'extensions', 'graphql', 'graphql_public', 'pgsodium', 'pgbouncer', 'net', 'cron'];
const SIR_ADI = /(^|_)(token|hash|secret|password|nonce|sha256|fingerprint|txid)(_|$)|^user_agent$|^provider_\w+_ref$/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KISA_AD = /^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/;

/** Beklenen durdurma: kullanıcıya yalnız iletisi yazılır */
export class Dur extends Error {}

export const ad = (x) => `"${String(x).replaceAll('"', '""')}"`;
/** Teslim paketinin okuma notundaki uyarı. "Yalnız site ve ilan" kipindeki ofiste müşteri kaydı tutulmaz. */
export const gizlilikNotu = (kipli) => `Bu klasör ${kipli ? 'ofisinizin kayıtlarını ve üyelerinizin' : 'müşterilerinizin'} kişisel verilerini içerir. Güvenli bir yerde saklayın.`;
export const metin = (x) => `'${String(x).replaceAll("'", "''")}'`;
export const ozet = (x) => createHash('sha256').update(x).digest('hex');
export async function dosyaOzeti(yol) {
  const h = createHash('sha256');
  for await (const parca of createReadStream(yol)) h.update(parca);
  return h.digest('hex');
}

// ------------------------------------------------------------------ Bayraklar ve hedef

/** @param {Record<string, 'deger' | 'anahtar'>} tanim · `ofisli: false`: kısa ad ve kimlik ikisi birden yazılmayabilir */
export function bayraklar(args, tanim, { ofisli = true } = {}) {
  const out = {};
  for (const a of args) {
    const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(a);
    if (!m || !Object.hasOwn(tanim, m[1])) throw new Dur(`tanınmayan bayrak: ${a}`);
    const [, isim, deger] = m;
    if (Object.hasOwn(out, isim)) throw new Dur(`--${isim} iki kez yazılmış`);
    if (tanim[isim] === 'anahtar' ? deger !== undefined : !deger) throw new Dur(tanim[isim] === 'anahtar' ? `--${isim} değer almaz` : `--${isim}=<değer> biçiminde yazılmalı`);
    out[isim] = deger ?? true;
  }
  if (!ofisli && !out['kisa-ad'] && !out.kimlik) return out;
  if (!out['kisa-ad'] || !out.kimlik) throw new Dur('--kisa-ad=<kısa ad> ve --kimlik=<ofis kimliği> birlikte gerekli');
  if (!KISA_AD.test(out['kisa-ad'])) throw new Dur('kısa ad biçimi geçersiz');
  if (!UUID.test(out.kimlik)) throw new Dur('kimlik biçimi geçersiz (küçük harfli UUID)');
  return out;
}

const yerelMi = (host) => host === '127.0.0.1' || host === 'localhost';
/** Depodaki yerel yığınların veritabanı kapıları: 54322 (Supabase CLI varsayılanı), 55322 (scripts/live-like-stack.sh) */
const YEREL_VT_KAPILARI = ['54322', '55322'];
/** CLI'nin yerel veritabanı adresi; yerel bir kapıda başka bir veritabanı da dinliyor olabilir, bu yüzden adresin tamamına bakılır */
const yerelVt = (u) => yerelMi(u.hostname) && YEREL_VT_KAPILARI.includes(u.port) && u.username === 'postgres' && u.password === 'postgres' && u.pathname === '/postgres' && !u.search;

/**
 * Bağlantıdan önceki koruma; sorun yoksa null. Yerel kurulum (demo-guard koşulları ve bilinen yerel veritabanı adresi) onaysız çalışır. Başka her hedef,
 * --canli-onay ile ana makine adının tam yazılmasını ister. Veritabanı ile depo adresi aynı projeyi göstermiyorsa onay da yetmez.
 */
export function hedefReddi(env, onay) {
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'DB_URL']) if (!env[k]) return `${k} tanımlı değil`;
  let url, vt;
  try {
    url = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
    vt = new URL(env.DB_URL);
    pgOrtami(env.DB_URL);
  } catch (e) {
    if (e instanceof Dur) return e.message;
    return 'NEXT_PUBLIC_SUPABASE_URL ya da DB_URL okunamadı';
  }
  if (yerelMi(url.hostname) !== yerelMi(vt.hostname)) return 'DB_URL ile NEXT_PUBLIC_SUPABASE_URL ayrı yerleri gösteriyor (biri yerel, öteki değil)';
  if (demoRefusal(env) === null && yerelVt(vt)) return null;
  if (!yerelMi(url.hostname)) {
    const proje = url.hostname.split('.')[0];
    if (url.protocol !== 'https:') return 'yerel olmayan adres https olmalı';
    if (vt.hostname !== `db.${url.hostname}` && decodeURIComponent(vt.username) !== `postgres.${proje}`) return 'DB_URL ile NEXT_PUBLIC_SUPABASE_URL ayrı projeleri gösteriyor';
  }
  if (onay !== url.host) return `hedef yerel kurulum değil. Doğru proje olduğundan eminseniz ekleyin: --canli-onay=${url.host}`;
  return null;
}

const PG_SECENEK = { sslmode: 'PGSSLMODE', sslrootcert: 'PGSSLROOTCERT', connect_timeout: 'PGCONNECT_TIMEOUT', application_name: 'PGAPPNAME' };
/** Bağlantı adresi psql'e ortam değişkenleriyle verilir: komut satırındaki parola süreç listesinde görünür */
export function pgOrtami(dbUrl) {
  const u = new URL(dbUrl);
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Dur('DB_URL postgresql:// ile başlamalı');
  const out = { PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: decodeURIComponent(u.pathname.slice(1)) || 'postgres' };
  for (const [k, v] of u.searchParams) {
    if (!PG_SECENEK[k]) throw new Dur(`DB_URL içinde desteklenmeyen seçenek: ${k}`);
    out[PG_SECENEK[k]] = v;
  }
  if (!yerelMi(u.hostname)) {
    out.PGSSLMODE ??= 'require';
    if (!['require', 'verify-ca', 'verify-full'].includes(out.PGSSLMODE)) throw new Dur('yerel olmayan veritabanında sslmode en az require olmalı');
  }
  return out;
}

/** Hata metninden bağlantı bilgisi ve anahtar temizlenir */
export function gizle(yazi, env = process.env) {
  let t = String(yazi)
    .replace(/postgres(ql)?:\/\/\S+/g, '<bağlantı>')
    .replace(/(server at |host name |host |user |role |database )"[^"]*"/g, '$1"<gizlendi>"')
    .replace(/\(\d+\.\d+\.\d+\.\d+\)/g, '(<gizlendi>)');
  for (const k of ['SUPABASE_SERVICE_ROLE_KEY', 'DB_URL']) if (env[k]) t = t.replaceAll(env[k], '<gizlendi>');
  return t;
}

/** `hazirlanma`: teslim paketinin hazırlanmaya başladığı an; yedek ondan sonra alınmış olmalı */
export function yedekReddi({ no, tarih, hazirlanma, simdi = new Date() }) {
  if (!no || !tarih) return '--yedek-no ve --yedek-tarihi gerekli (son yedeğin numarası ve bittiği an)';
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(tarih) || Number.isNaN(Date.parse(tarih))) return '--yedek-tarihi saat ve saat dilimiyle yazılmalı (ör. 2026-12-24T01:30:00Z)';
  const saat = (simdi - new Date(tarih)) / 3_600_000;
  if (saat < 0) return 'yedek tarihi ileri bir an';
  if (saat > TAZELIK_SAAT) return `yedek ${TAZELIK_SAAT} saatten eski: yeni yedek alın`;
  if (hazirlanma && new Date(tarih) < new Date(hazirlanma)) return 'yedek paketten eski: teslimden sonra yeni yedek alın';
  return null;
}

// ------------------------------------------------------------------ Veritabanı

/** psql çıktısını satır satır verir. Bir komut hata verirse betik orada durur, açık işlem geri alınır. */
export async function* sorguSatirlari(sql, env = process.env) {
  const p = spawn('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PGCLIENTENCODING: 'UTF8', PGCONNECT_TIMEOUT: '15', ...pgOrtami(env.DB_URL) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let hata = '';
  const bitti = new Promise((resolve) => {
    p.on('error', (e) => resolve(e.code === 'ENOENT' ? 'psql bulunamadı (PostgreSQL istemcisi kurulu olmalı)' : e.message));
    p.on('close', (kod) => resolve(kod === 0 ? null : hata.trim() || `psql ${kod} ile bitti`));
  });
  p.stderr.setEncoding('utf8').on('data', (d) => (hata += d));
  p.stdin.on('error', () => {}); // psql erken biterse neden stderr'dedir
  p.stdin.end(sql);
  for await (const satir of createInterface({ input: p.stdout, crlfDelay: Infinity })) if (satir) yield satir;
  const neden = await bitti;
  if (neden) throw new Dur(`veritabanı: ${gizle(neden, env)}`);
}
export async function sorgu(sql, env) {
  const out = [];
  for await (const s of sorguSatirlari(sql, env)) out.push(s);
  return out;
}

/** Özetlerin iki çalışmada aynı metinden hesaplanması için sabit gösterim; satır güvenliği yüzünden eksik okuma sessiz kalmaz, hata olur */
export const OTURUM = `set local row_security = off; set local statement_timeout = 0; set local lock_timeout = '10s'; set local timezone = 'UTC'; set local datestyle = 'ISO, MDY'; set local intervalstyle = 'postgres'; set local extra_float_digits = 1; set local bytea_output = 'hex'; set local search_path = '';`;
export const OKUMA_BASI = `begin isolation level repeatable read read only; ${OTURUM}`;

const KATALOG_SQL = `${OKUMA_BASI}
select json_build_object(
 'tablolar', (select json_agg(json_build_object('sema', n.nspname, 'ad', c.relname,
    'sutunlar', (select json_agg(json_build_object('ad', a.attname, 'tip', t.typname, 'okunur', has_column_privilege('authenticated', c.oid, a.attnum, 'select')) order by a.attnum)
                   from pg_catalog.pg_attribute a join pg_catalog.pg_type t on t.oid = a.atttypid where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
    'pk', coalesce((select json_agg(a.attname order by a.attnum) from pg_catalog.pg_constraint k join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = any (k.conkey) where k.conrelid = c.oid and k.contype = 'p'), '[]'),
    'politikalar', coalesce((select json_agg(pg_catalog.pg_get_expr(p.polqual, p.polrelid)) from pg_catalog.pg_policy p where p.polrelid = c.oid and p.polcmd in ('r', '*') and p.polpermissive), '[]')
   ) order by n.nspname, c.relname)
   from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'f') and not c.relispartition and n.nspname !~ '^(pg_|information_schema$)' and n.nspname <> all (array[${SISTEM_SEMALARI.map(metin)}])),
 'baglar', (select json_agg(json_build_object('sema', n.nspname, 'tablo', c.relname, 'hedefSema', hn.nspname, 'hedef', h.relname, 'sil', k.confdeltype,
    'sutunlar', (select json_agg(a.attname order by x.o) from unnest(k.conkey) with ordinality x (n, o) join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = x.n),
    'hedefSutunlar', (select json_agg(a.attname order by x.o) from unnest(k.confkey) with ordinality x (n, o) join pg_catalog.pg_attribute a on a.attrelid = k.confrelid and a.attnum = x.n)))
   from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.conrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   join pg_catalog.pg_class h on h.oid = k.confrelid join pg_catalog.pg_namespace hn on hn.oid = h.relnamespace
  where k.contype = 'f' and n.nspname <> all (array[${SISTEM_SEMALARI.map(metin)}])));
rollback;
`;
export const katalogOku = async (env) => JSON.parse((await sorgu(KATALOG_SQL, env)).join(''));

// ------------------------------------------------------------------ Kapsam

/**
 * Tabloları sınıflandırır: ofise ait (kok / dogrudan / dolayli), genel, hesap; geri kalanı `bilinmeyen` (betikler durur).
 * Ofis satırıyla birlikte silinmeyen ofis tablosu da bilinmeyendir: silme yarım kalmasın.
 */
export function kapsamBelirle({ tablolar, baglar }) {
  const bilinmeyen = [];
  const kapsam = new Map();
  const bizim = baglar.filter((b) => b.sema === 'public' && b.hedefSema === 'public');
  const adaylar = [];
  for (const t of tablolar) {
    if (t.sema !== 'public') bilinmeyen.push(`${t.sema}.${t.ad} (tanınmayan şema)`);
    else if (t.ad === 'organizations') kapsam.set(t.ad, { ...t, tur: 'kok', sutun: 'id' });
    else {
      const ofis = new Set(t.sutunlar.filter((s) => ['organization_id', 'org_id'].includes(s.ad)).map((s) => s.ad));
      for (const b of bizim) if (b.tablo === t.ad && b.hedef === 'organizations' && b.sutunlar.length === 1) ofis.add(b.sutunlar[0]);
      if (ofis.size > 1) bilinmeyen.push(`${t.ad} (birden çok ofis sütunu: ${[...ofis].join(', ')})`);
      else if (ofis.size === 1) kapsam.set(t.ad, { ...t, tur: 'dogrudan', sutun: [...ofis][0] });
      else adaylar.push(t);
    }
  }
  // Dolaylı bağ: ofise ait bir tabloyu gösteren tablo; halka halka genişler
  let kalan = adaylar;
  for (let ilerledi = true; ilerledi; ) {
    ilerledi = false;
    const halka = new Set(kapsam.keys());
    kalan = kalan.filter((t) => {
      const ust = bizim.filter((b) => b.tablo === t.ad && halka.has(b.hedef));
      if (!ust.length) return true;
      kapsam.set(t.ad, { ...t, tur: 'dolayli', ust });
      ilerledi = true;
      return false;
    });
  }
  const genel = [];
  const hesap = [];
  for (const t of kalan) {
    if (Object.hasOwn(GENEL_TABLOLAR, t.ad)) genel.push(t.ad);
    else if (t.ad === HESAP_TABLOSU) hesap.push(t.ad);
    else bilinmeyen.push(`${t.ad} (ofisle ilgisi bilinmiyor)`);
  }
  const zincir = new Set(['organizations']);
  for (let boy = 0; boy !== zincir.size; ) {
    boy = zincir.size;
    for (const b of bizim) if (b.sil === 'c' && zincir.has(b.hedef)) zincir.add(b.tablo);
  }
  for (const t of kapsam.values()) if (!zincir.has(t.ad) && t.ad !== DOSYA_KUYRUGU) bilinmeyen.push(`${t.ad} (ofis silinince satırları silinmiyor)`);
  const sirali = [...kapsam.values()].sort((a, b) => (a.ad < b.ad ? -1 : 1));
  return { kapsam: sirali, genel, hesap, bilinmeyen };
}

/** `takma` adlı satırın bu ofise ait olma koşulu (SQL) */
export function ofisKosulu(kapsam, tabloAdi, takma, kimlik, derinlik = 0) {
  const t = kapsam.kapsam.find((x) => x.ad === tabloAdi);
  if (t.tur !== 'dolayli') return `${takma}.${ad(t.sutun)} = ${metin(kimlik)}::uuid`;
  const kosullar = t.ust.map((b, i) => {
    const u = `u${derinlik}_${i}`;
    const esit = b.sutunlar.map((s, j) => `${u}.${ad(b.hedefSutunlar[j])} = ${takma}.${ad(s)}`).join(' and ');
    return `exists (select 1 from public.${ad(b.hedef)} ${u} where ${esit} and ${ofisKosulu(kapsam, b.hedef, u, kimlik, derinlik + 1)})`;
  });
  return kosullar.length === 1 ? kosullar[0] : `(${kosullar.join(' or ')})`;
}

/**
 * Teslim kararı üründeki yetkilerden türetilir: ofis üyesinin (`authenticated`) okuyamadığı sütun, politikası olmayan ya da yalnız
 * platform yöneticisine açık tablo teslim edilmez. Okunabilse de sır / özet adlı ve ikili (bytea) sütunlar dışarıdadır.
 */
export function teslimKarari(t) {
  // İade tablosu yalnız konsola açıktır; ofis geçerli tutarı ve tarihi office_payments() ile okur, pakette de yalnız onlar vardır
  if (t.ad === IADELER) {
    const verilen = ['event_id', 'amount', 'currency', 'refunded_on'];
    return { dahil: true, neden: null, sutunlar: verilen, haric: t.sutunlar.filter((s) => !verilen.includes(s.ad)).map((s) => ({ ad: s.ad, neden: 'platform iç alanı' })) };
  }
  const ofiseAcik = t.politikalar.some((p) => !/is_super_admin/.test(p ?? '') || /org_ids|has_org_permission|organization_id|auth\.uid/.test(p));
  const haric = [];
  const sutunlar = [];
  for (const s of t.sutunlar) {
    const neden = !s.okunur ? 'platform iç alanı' : s.tip === 'bytea' || SIR_ADI.test(s.ad) ? 'jeton / özet / iz alanı' : null;
    if (neden) haric.push({ ad: s.ad, neden });
    else sutunlar.push(s.ad);
  }
  if (!ofiseAcik || !sutunlar.length) return { dahil: false, neden: 'platformun iç kaydı (ofis panelinde görünmez)', sutunlar: [], haric: [] };
  return { dahil: true, neden: null, sutunlar, haric };
}

// ------------------------------------------------------------------ Veritabanı ile API aynı kurulum mu

/** İki taraftan okunan kurulum kimliği aynı mı; değilse neden. `karsilikli`: her tarafın son işlem kaydı öteki tarafta da bulundu */
export function kurulumFarki(vt, api, karsilikli) {
  const ayni = (a, b) => (!a && !b) || (Boolean(a && b) && String(a.id) === String(b.id) && Date.parse(a.created_at) === Date.parse(b.created_at));
  if (!vt.varsayilan || !api.varsayilan) return 'varsayılan ofis iki taraftan da okunamadı';
  if (!ayni(vt.varsayilan, api.varsayilan)) return 'varsayılan ofis farklı';
  if (!karsilikli) return 'son işlem kayıtları birbirini tutmuyor';
  return null;
}

/**
 * Kayıtlar DB_URL'den, dosyalar API'den silinir; ikisi ayrı kurulumsa biri yanlış yerdir. Varsayılan ofis ve her iki tarafın son
 * işlem kaydı karşılıklı aranır (kayıtlar eklenmeye devam ettiği için "son" olanlar eşit olmayabilir, ama ötekinde bulunmalıdır).
 */
export async function ayniKurulum(db, env) {
  const oku = async (q) => {
    const { data, error } = await q;
    if (error) throw new Dur(`API okunamadı: ${gizle(error.message, env)}`);
    return data[0] ?? null;
  };
  const satir = async (sql) => {
    const [s] = await sorgu(`${OKUMA_BASI} ${sql} rollback;`, env);
    return s ? JSON.parse(s) : null;
  };
  const kayit = "select json_build_object('id', id, 'created_at', created_at)::text from public.audit_logs";
  const vt = { varsayilan: await satir("select json_build_object('id', id, 'created_at', created_at)::text from public.organizations where is_default;"), sonKayit: await satir(`${kayit} order by id desc limit 1;`) };
  const api = { varsayilan: await oku(db.from('organizations').select('id, created_at').eq('is_default', true)), sonKayit: await oku(db.from('audit_logs').select('id, created_at').order('id', { ascending: false }).limit(1)) };
  const es = (a, b) => Boolean(a && b) && a.id === b.id && Date.parse(a.created_at) === Date.parse(b.created_at);
  const vtdeki = api.sonKayit && (await satir(`${kayit} where id = ${Number(api.sonKayit.id)};`));
  const apideki = vt.sonKayit && (await oku(db.from('audit_logs').select('id, created_at').eq('id', vt.sonKayit.id)));
  const neden = kurulumFarki(vt, api, (!api.sonKayit || es(api.sonKayit, vtdeki)) && (!vt.sonKayit || es(vt.sonKayit, apideki)));
  if (neden) throw new Dur(`DB_URL ile NEXT_PUBLIC_SUPABASE_URL aynı kurulum değil (${neden}); hiçbir şey yapılmadı`);
}

/** Koşula uyan satırların sayısı ve sıradan bağımsız içerik özeti (`n|özet`) */
export const ozetSql = (tablo, kosul, ifade = 't::text') =>
  `count(*) as n, coalesce(sum(('x' || substr(md5(${ifade}), 1, 15))::bit(60)::bigint), 0)::text as h from ${tablo} t where ${kosul}`;

/**
 * Ofisin dosyaları: ofis klasöründekiler ve eski kovada bu ofisin görsellerinin gösterdikleri. `ortak`: başka ofis de gösteriyor;
 * kopyası teslim edilir, depodan silinmez. `etiket` ve `surum` aynı boyda değişen içeriği yakalar.
 */
export function dosyaSql(kapsam, kimlik) {
  const medya = kapsam.kapsam.find((t) => t.ad === 'media_assets');
  const klasorde = `starts_with(o.name, ${metin(`organizations/${kimlik}/`)})`;
  const gosteren = (islec) => `exists (select 1 from public.media_assets m where m.legacy_path = o.name and m.organization_id ${islec} ${metin(kimlik)})`;
  const eskiVar = medya?.sutunlar.some((s) => s.ad === 'legacy_path');
  const eski = eskiVar ? ` or (o.bucket_id = 'property-images' and ${gosteren('=')})` : '';
  const ortak = eskiVar ? `(not ${klasorde} and ${gosteren('<>')})` : 'false';
  return `select json_build_object('kova', o.bucket_id, 'yol', o.name, 'boyut', (o.metadata ->> 'size')::bigint, 'etiket', o.metadata ->> 'eTag', 'surum', to_jsonb(o) ->> 'version', 'ortak', ${ortak})::text from storage.objects o
    where coalesce((to_jsonb(o) ->> 'is_delete_marker')::boolean, false) = false and (${klasorde}${eski}) order by o.bucket_id, o.name`;
}

/** Mevzuatta geçen saklama süreleri (yıl); hangisinin geçerli olduğu silme komutunda elle yazılır */
export const SAKLAMA_YILLARI = ['5', '10'];
/** Silinen ofisten yalnız saklanan ödeme kaydını taşıyan satırın kısa adı (ofisin adından iz taşımaz) */
export const kabukAdi = (kimlik) => `saklanan-${kimlik.replaceAll('-', '').slice(0, 12)}`;

/**
 * Ödeme kaydı olan ofis silinirken KALANLAR; burada adı geçmeyen her tablo, satır ve sütun gider.
 *   `kalan`  olduğu gibi kalan sütun ve nedeni · `sabit` şema boş bırakmaya izin vermediği için yer tutucu yazılan sütun (SQL)
 * `t` eski satırdır. Yalnız para hareketi olan ödeme satırı kalır; başarısız ve bekleyen deneme gider.
 * Elle dönem uzatmada geçerli kayıt son düzeltmedir (DUZELTMELER). Geçerli türü "ücretsiz" olan zincir ödeme sayılmaz ve kalmaz;
 * "havaleyle ödendi" olan özgün satır, bütün düzeltmeleri ve iadeleri kalır (kişi ve neden boşalır).
 * Türü seçilmemiş, tutarı yazılmamış satır (eski uzatma) tahsilat olabilir de olmayabilir de; `tutarsiz: 'sil'` yalnız onları
 * dışarıda bırakır. Seçimi betik yapmaz, komutta yazılır (TUTARSIZ_SECIMLERI).
 */
export const TUTARSIZ_SECIMLERI = ['sakla', 'sil'];
const TUTARLI = 'coalesce(t.amount, 0) > 0';
const sutunuVar = (kapsam, t, s) => kapsam.kapsam.some((x) => x.ad === t && x.sutunlar.some((c) => c.ad === s));

/** Elle uzatma kayıtlarının düzeltmeleri; seq en büyük olan geçerlidir */
export const DUZELTMELER = 'subscription_extension_corrections';
/**
 * Türü yazılı uzatma ve düzeltmeleri veritabanında silinemez (subscription_extension_guard). Yalnız ofis silme betikleri, işlem içinde
 * o ofisin kimliğini bu ayara yazarak siler.
 */
export const silmeIzni = (kimlik) => `set local karays.ofis_silme = ${metin(kimlik)};`;

/** `t` ödeme satırının geçerli değeri (son düzeltme, yoksa özgün satır); sütun şemada yoksa null */
export function gecerliIfade(kapsam, sutun, t = 't') {
  if (!sutunuVar(kapsam, 'subscription_payment_events', 'extension_type')) return null;
  const ozgun = `${t}.${ad(sutun)}`;
  if (!sutunuVar(kapsam, DUZELTMELER, 'seq')) return ozgun;
  const son = `from public.${DUZELTMELER} d where d.event_id = ${t}.id`;
  return `(case when exists (select 1 ${son}) then (select d.${ad(sutun)} ${son} order by d.seq desc limit 1) else ${ozgun} end)`;
}
/** Havalenin iadeleri; refund_id başına seq en büyük olan geçerlidir, `voided` iade sayılmaz */
export const IADELER = 'subscription_extension_refunds';
/** Geçerli iade satırı olma koşulu (`t`: iade satırı) */
export const gecerliIade = (t = 't') => `(not ${t}.voided and not exists (select 1 from public.${IADELER} y where y.refund_id = ${t}.refund_id and y.seq > ${t}.seq))`;
const turIfadesi = (kapsam) => gecerliIfade(kapsam, 'extension_type');
/** Yalnız platformun okuduğu işlem kayıtları (veritabanında audit_extension_platform_only, audit_refund_platform_only); teslim paketine konmaz */
export const PLATFORM_ISLEMLERI = ['subscription.extension_type', 'subscription.extension_corrected', 'subscription.refund_added', 'subscription.refund_corrected'];
/** Platformun yaptığı işlemin kodları (veritabanında audit_is_platform_action); teslim paketinde yapan "KARAYS" yazılır */
export const PLATFORM_YAPAN = '^(subscription|organization|platform|design_family|plan)\\.';
/**
 * Teslim paketinde satır düzeyi kural, ofisin üründe okuduğu gibi: `disarida` pakete girmeyen satırın koşulu (SQL), `deger` sütunun
 * yerine yazılacak ifade. Türü yazılı uzatmanın yalnız geçerli değeri verilir; belge numarası ve yazan verilmez.
 */
export function teslimSatirKurali(kapsam, tablo) {
  if (tablo === IADELER) return { disarida: `not ${gecerliIade()}`, deger: {} };
  if (tablo === 'audit_logs') {
    // Geçiş (IK) uygulanmışsa satırda ad zaten yoktur; uygulanmamışsa paket yine vermez
    const platform = `((t.actor_id is not null or t.actor_label is not null) and (t.action ~ ${metin(PLATFORM_YAPAN)} or (exists (select 1 from public.profiles p where p.id = t.actor_id and p.is_super_admin)
      and not exists (select 1 from public.organization_members m where m.organization_id = t.organization_id and m.user_id = t.actor_id and m.status = 'active'))))`;
    return { disarida: `t.action in (${PLATFORM_ISLEMLERI.map(metin).join(', ')})`, deger: { actor_id: `(case when ${platform} then null else t.actor_id end)`, actor_label: `(case when ${platform} then 'KARAYS' else t.actor_label end)` } };
  }
  // Ödeme satırını yazan her zaman platformdur; ofise verilmez
  const yazan = sutunuVar(kapsam, tablo, 'created_by') ? { created_by: 'null::uuid' } : {};
  if (tablo !== 'subscription_payment_events') return { disarida: null, deger: {} };
  if (!turIfadesi(kapsam)) return { disarida: null, deger: yazan };
  const uzatmada = (s, ifade) => `(case when t.extension_type is null then t.${ad(s)} else ${ifade} end)`;
  return {
    disarida: null,
    deger: {
      ...Object.fromEntries(['extension_type', 'amount', 'currency', 'paid_on'].map((s) => [s, gecerliIfade(kapsam, s)])),
      ...yazan,
      ...Object.fromEntries(['document_no'].filter((s) => sutunuVar(kapsam, tablo, s)).map((s) => [s, uzatmada(s, 'null')])),
    },
  };
}
/**
 * Pakete numarası konmayan hesaplar: ofisin üyesi olmayan herkes (KARAYS yöneticisi, davetli olup hiç üye olmamış kişi, başka ofisin
 * kişisi). Ofisten ayrılmış üye ofisin kendi kişisidir, numarası kalır; ayrıldığı çıkarma kaydından ya da kabul edilmiş davetinden
 * bilinir. Bugün platform yöneticisi olan eski üye ofisin kişisi sayılmaz.
 */
export function yabanciHesapSql(kapsam, kimlik) {
  const K = metin(kimlik);
  const kabul = [['organization_invitations', 'user_id'], ['organization_member_invites', 'accepted_user_id']]
    .filter(([t, s]) => sutunuVar(kapsam, t, s))
    .map(([t, s]) => `exists (select 1 from public.${ad(t)} t where t.organization_id = ${K} and t.${ad(s)} = u.id and t.status = 'accepted')`);
  const ayrilan = [`exists (select 1 from public.audit_logs a where a.organization_id = ${K} and a.action = 'member.removed' and a.target_id = u.id::text)`, ...kabul].join(' or ');
  return `select u.id::text from auth.users u where not exists (select 1 from public.organization_members m where m.organization_id = ${K} and m.user_id = u.id)
    and ((${ayrilan}) is not true or exists (select 1 from public.profiles p where p.id = u.id and p.is_super_admin))`;
}
// Kaçışlı tırnak metnin parçasıdır, değerin açılışı sayılmaz
const HESAP_NO = /(?<!\\)"([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})"(?!\s*:)|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
/**
 * JSON satırında o hesapların numarasını boşaltır. Tablo ve sütun adına bakmaz: yeni eklenen "kim yaptı" sütunu ve iç içe alan da
 * kapsanır. Numaranın kendisi olan değer null olur (sütun boş bırakılmış gibi; türü bozulmaz), başka metnin içindeyse "KARAYS" yazılır.
 */
export const kimlikBosalt = (satir, yabanci) => satir.replace(HESAP_NO, (tam, deger) => (yabanci.has(deger ?? tam) ? (deger ? 'null' : 'KARAYS') : tam));

/** Elle uzatmanın verilen türde olma koşulu */
export const uzatmaKosulu = (kapsam, tur) => (turIfadesi(kapsam) ? `${turIfadesi(kapsam)} = ${metin(tur)}` : 'false');
/** Ne olacağı sorulacak satır: tutarı yazılmamış ve türü bilinmiyor */
export const tutarsizKosulu = (kapsam) => `not (${TUTARLI})${turIfadesi(kapsam) ? ` and ${turIfadesi(kapsam)} is null` : ''}`;

export function saklananTanimi(kapsam, kimlik, { tutarsiz = 'sakla' } = {}) {
  const sutun = (t, s) => sutunuVar(kapsam, t, s);
  if (!sutun('subscription_payment_events', 'id')) return [];
  const K = `${metin(kimlik)}::uuid`;
  const tur = sutun('subscription_payment_events', 'kind');
  const faturaVar = sutun('org_billing_profiles', 'legal_name');
  // Türü boş eski iptal kaydı ancak tutarı varsa para hareketidir; tutarsızı yalnız "iptal edildi" bilgisidir
  const uzatma = turIfadesi(kapsam);
  const secim = tutarsiz === 'sil' ? (uzatma ? ` and (${uzatma} = 'bank_transfer' or (${uzatma} is null and ${TUTARLI}))` : ` and ${TUTARLI}`) : uzatma ? ` and ${uzatma} is distinct from 'free'` : '';
  const harf = (i) => `'S' || translate(substr(md5(${metin(kimlik)} || ${i}), 1, 4), '0123456789abcdef', 'ABCDEFGHIJKLMNOP')`;
  const odemeKosulu = `t.organization_id = ${K} and (t.status = 'succeeded'${tur ? ` or t.kind = 'refund' or (t.kind is null and t.status = 'cancelled' and ${TUTARLI})` : ` or (t.status = 'cancelled' and ${TUTARLI})`})${secim}`;
  const tanim = [
    {
      tablo: 'organizations',
      kosul: `t.id = ${K}`,
      kalan: { id: 'ödeme satırlarının bağlandığı kimlik' },
      sabit: {
        name: faturaVar ? `case when exists (select 1 from public.org_billing_profiles f where f.organization_id = t.id) then 'Saklanan ödeme kaydı' else t.name end` : 't.name',
        slug: metin(kabukAdi(kimlik)),
        reference_prefix: `(select x.p from (select g, ${harf('g')} as p from generate_series(1, 200) g) x where not exists (select 1 from public.organizations o where o.reference_prefix = x.p) order by x.g limit 1)`,
        status: "'cancelled'::public.org_status",
      },
      not: 'ad yalnız fatura bilgisi hiç yazılmamışsa kalır (müşterinin adı)',
    },
    {
      tablo: 'subscription_payment_events',
      kosul: odemeKosulu,
      kalan: {
        id: 'satır kimliği',
        organization_id: 'ofis bağı',
        amount: 'tutar',
        currency: 'para birimi',
        occurred_at: 'ödeme ya da iade anı (elle uzatmada konsola giriş anı)',
        created_at: 'kayıt anı',
        status: 'başarılı / iptal',
        kind: 'ödeme mi iade mi',
        period_end: 'ödemenin karşıladığı dönemin sonu',
        provider: 'ödeme yolu (elle ya da sağlayıcı adı)',
        applied: 'aboneliğe işlendi mi',
        extension_type: 'elle uzatmanın türü',
        paid_on: 'havalenin günü',
        document_no: 'dekont ya da fatura numarası',
      },
      sabit: { provider_event_id: "'saklanan-' || t.id::text" },
    },
    {
      tablo: DUZELTMELER,
      kosul: `t.organization_id = ${K} and exists (select 1 from public.subscription_payment_events o where o.id = t.event_id and ${odemeKosulu.replace(/\bt\./g, 'o.')})`,
      kalan: {
        id: 'satır kimliği',
        organization_id: 'ofis bağı',
        event_id: 'düzelttiği ödeme satırı',
        seq: 'düzeltme sırası; en büyüğü geçerli',
        extension_type: 'düzeltilen tür',
        amount: 'tutar',
        currency: 'para birimi',
        paid_on: 'havalenin günü',
        document_no: 'dekont ya da fatura numarası',
        created_at: 'düzeltme anı',
      },
      sabit: {},
      not: 'düzelten kişi ve neden (serbest metin) kalmaz',
    },
    {
      tablo: IADELER,
      kosul: `t.organization_id = ${K} and exists (select 1 from public.subscription_payment_events o where o.id = t.event_id and ${odemeKosulu.replace(/\bt\./g, 'o.')})`,
      kalan: {
        id: 'satır kimliği',
        organization_id: 'ofis bağı',
        event_id: 'iadesi yapılan ödeme satırı',
        refund_id: 'iadenin kimliği',
        seq: 'düzeltme sırası; en büyüğü geçerli',
        voided: 'iade geçersiz sayıldı mı',
        amount: 'iade tutarı',
        currency: 'para birimi',
        refunded_on: 'iade günü',
        document_no: 'dekont ya da belge numarası',
        created_at: 'kayıt anı',
      },
      sabit: {},
      not: 'yazan kişi ve neden (serbest metin) kalmaz',
    },
    {
      tablo: 'org_billing_profiles',
      kosul: `t.organization_id = ${K}`,
      kalan: { organization_id: 'ofis bağı', legal_name: 'müşterinin adı / unvanı', tax_kind: 'numara türü', tax_number: 'vergi ya da kimlik numarası', tax_office: 'vergi dairesi', city: 'adres', district: 'adres', address_line: 'adres' },
      sabit: { billing_email: "'silindi@silindi.invalid'" },
    },
  ];
  return tanim
    .filter((x) => kapsam.kapsam.some((t) => t.ad === x.tablo))
    .map((x) => {
      const hepsi = kapsam.kapsam.find((t) => t.ad === x.tablo).sutunlar.map((c) => c.ad);
      const kalan = Object.keys(x.kalan).filter((c) => hepsi.includes(c));
      const sabit = Object.entries(x.sabit).filter(([c]) => hepsi.includes(c));
      return { ...x, kalanlar: kalan, sabitler: sabit, giden: hepsi.filter((c) => !kalan.includes(c) && !Object.hasOwn(x.sabit, c)) };
    });
}

/** Satırın başka bir ofise ait olma koşulu (ofissiz satır başka ofisin sayılmaz) */
export function digerKosulu(kapsam, t, kimlik) {
  if (t.tur === 'dolayli') return `not ${ofisKosulu(kapsam, t.ad, 't', kimlik)}`;
  return `t.${ad(t.sutun)} <> ${metin(kimlik)}::uuid`;
}
/** Hesabı gösteren sütunlar (profiles dışında) */
export const hesapBaglari = (katalog) => katalog.baglar.filter((b) => b.sema === 'public' && b.sutunlar.length === 1 && b.tablo !== 'profiles' && ((b.hedefSema === 'auth' && b.hedef === 'users') || (b.hedefSema === 'public' && b.hedef === 'profiles')));
export const uuidDizisi = (l) => `array[${l.map(metin).join(', ')}]::uuid[]`;

/**
 * Ofisin DIŞINDA kalan her şeyin özeti: işlemden önce ve sonra karşılaştırılır, tek satır değişmişse işlem geri alınır.
 * `ofissizSerbest`: ofissiz işlem kaydında değişmesi beklenen öteki sütunlar (çalışan silmede adın yazılı olduğu etiketler)
 */
export function digerOzetSql({ katalog, kapsam, kimlik, silinecek = [], ofissizSerbest = [] }) {
  const hesapSutunlari = (tablo) => hesapBaglari(katalog).filter((b) => b.tablo === tablo).map((b) => b.sutunlar[0]);
  return [
    ...kapsam.kapsam.flatMap((t) => {
      const tam = `public.${ad(t.ad)}`;
      const satirlar = [`select ${metin(t.ad)}, ${ozetSql(tam, digerKosulu(kapsam, t, kimlik))}`];
      // Ofissiz satırlar (platform işlem kaydı): silinen hesabın kimliği boşalır, başka hiçbir alan değişmez
      if (t.tur === 'dogrudan') satirlar.push(`select ${metin(`${t.ad} (ofissiz)`)}, ${ozetSql(tam, `t.${ad(t.sutun)} is null`, `(to_jsonb(t) - array[${[...hesapSutunlari(t.ad), ...ofissizSerbest].map(metin).join(', ')}]::text[])::text`)}`);
      return satirlar;
    }),
    ...kapsam.genel.map((t) => `select ${metin(t)}, ${ozetSql(`public.${ad(t)}`, 'true')}`),
    `select 'profiles', ${ozetSql('public.profiles', `t.id <> all (${uuidDizisi(silinecek)})`)}`,
    `select 'hesaplar', ${ozetSql('auth.users', `t.id <> all (${uuidDizisi(silinecek)})`, 't.id::text')}`,
  ].join('\n union all ');
}
export const DIGER_DENETIMI = `select string_agg(coalesce(a.tablo, b.tablo), ', ') into v from (select * from pg_temp.ofis_ozet where asama = 'once') a
    full join (select * from pg_temp.ofis_ozet where asama = 'sonra') b on b.tablo = a.tablo where (a.n, a.h) is distinct from (b.n, b.h);
  if v is not null then raise exception 'silme başka kayıtları da değiştiriyordu: %', v; end if;`;

/** `kabukOlur`: silinmiş, yalnız ödeme kaydı saklanan ofis de kabul edilir (yarıda kalan dosya silmeyi sürdürmek için) */
export async function ofisOku({ kimlik, kisaAd, kabukOlur = false }, env) {
  const [satir] = await sorgu(`${OKUMA_BASI} select json_build_object('id', id, 'slug', slug, 'name', name, 'is_default', is_default, 'status', status)::text from public.organizations where id = ${metin(kimlik)}; rollback;`, env);
  const ofis = satir ? JSON.parse(satir) : null;
  const kabuk = ofis?.slug === kabukAdi(kimlik);
  if (kabuk && !kabukOlur) throw new Dur('bu ofis silinmiş, yalnız saklanan ödeme kaydı duruyor; süre dolunca ofis:saklanan komutu kullanılır');
  if (ofis && !kabuk && ofis.slug !== kisaAd) throw new Dur('kısa ad ile kimlik aynı ofisi göstermiyor');
  return ofis && { ...ofis, kabuk };
}

export function kapsamiDogrula(katalog) {
  const k = kapsamBelirle(katalog);
  if (k.bilinmeyen.length) throw new Dur(`şemada karar verilmemiş tablo var; hiçbir şey yapılmadı:\n  - ${k.bilinmeyen.join('\n  - ')}\nKural: scripts/ofis-ortak.mjs (GENEL_TABLOLAR), docs/operations/ofis-teslim-silme.md`);
  return k;
}

// ------------------------------------------------------------------ Paket

/** Paketi içerik listesine göre doğrular. `taze: false`: yalnız bütünlük ve kimlik (yarıda kalan silmenin devamı) */
export async function paketDogrula(klasor, { kimlik, kisaAd, kaynak, simdi = new Date(), taze = true }) {
  const sorunlar = [];
  const liste = path.join(klasor, 'icerik.json');
  if (!existsSync(liste) || !existsSync(`${liste}.sha256`)) return { icerik: null, sorunlar: ['pakette icerik.json ya da icerik.json.sha256 yok'] };
  const ham = readFileSync(liste);
  if (readFileSync(`${liste}.sha256`, 'utf8').split(/\s/)[0] !== ozet(ham)) return { icerik: null, sorunlar: ['icerik.json kendi özet dosyasıyla uyuşmuyor (paket bozuk ya da değiştirilmiş)'] };
  let icerik;
  try {
    icerik = JSON.parse(ham);
  } catch {
    icerik = {};
  }
  if (icerik.bicim !== PAKET_BICIMI || ![icerik.tablolar, icerik.depo_dosyalari, icerik.ortak_dosyalar, icerik.eksik_dosyalar, icerik.paket_dosyalari].every(Array.isArray)) return { icerik: null, sorunlar: ['icerik.json tanınan biçimde değil'] };
  if (icerik.ofis?.kimlik !== kimlik || icerik.ofis?.kisa_ad !== kisaAd) sorunlar.push('paket başka bir ofise ait (kısa ad ya da kimlik uyuşmuyor)');
  if (icerik.kaynak !== kaynak) sorunlar.push('paketin kaynak adresi bu kurulum değil');
  const saat = (simdi - new Date(icerik.hazirlanma)) / 3_600_000;
  if (!(saat >= 0)) sorunlar.push('paketin tarihi okunamadı ya da ileri bir an');
  else if (taze && saat > TAZELIK_SAAT) sorunlar.push(`paket ${TAZELIK_SAAT} saatten eski: teslimi yeniden çalıştırın`);
  for (const d of icerik.paket_dosyalari) {
    const tam = path.resolve(klasor, String(d.yol));
    if (!tam.startsWith(path.resolve(klasor) + path.sep)) sorunlar.push(`paket dışını gösteren yol: ${d.yol}`);
    else if (!existsSync(tam)) sorunlar.push(`pakette eksik dosya: ${d.yol}`);
    else if (statSync(tam).size !== d.boyut || (await dosyaOzeti(tam)) !== d.sha256) sorunlar.push(`bozuk dosya: ${d.yol}`);
  }
  const pakette = new Map(icerik.paket_dosyalari.map((d) => [d.yol, d]));
  for (const d of [...icerik.depo_dosyalari, ...icerik.ortak_dosyalar]) {
    const p = pakette.get(d.paket_yolu);
    if (!p || p.sha256 !== d.sha256 || p.boyut !== d.boyut) sorunlar.push(`depodaki dosyanın pakette karşılığı yok: ${d.kova}/${d.yol}`);
  }
  return { icerik, sorunlar };
}

/** Betiğin ana işlevini çalıştırır. Çıkış: 0 tamam · 1 beklenmeyen hata · 2 koruma durdurdu · 3 dosya silme yarıda kaldı */
export async function calistir(ana) {
  try {
    process.exitCode = (await ana()) ?? 0;
  } catch (e) {
    console.error(`✗ ${gizle(e instanceof Dur ? e.message : (e.stack ?? e))}`);
    process.exitCode = e instanceof Dur ? 2 : 1;
  }
}
