/**
 * OTS · tek ofisin verisini teslim eden ve silen betikler (scripts/ofis-teslim.mjs, scripts/ofis-sil.mjs), yerel veritabanı ve depoyla.
 * İki kurgusal ofis aynı verilerle kurulur; biri teslim edilip silinir, ötekinin (ve kurulumdaki bütün başka ofislerin) her tablosunun
 * satır özeti ile her dosyasının SHA-256'sı öncesiyle karşılaştırılır. Karşılaştırma betiğin kendi koduna dayanmaz.
 *
 *   OTS-01  gerçek şemada kararsız tablo yok; teslim edilmeyen tabloların listesi bilinen liste
 *   OTS-02  teslim: bütün kayıtlar, açıklamalar, fotoğraf ve logo pakette; BOM, formül koruması, özetler; sır ve başka ofis verisi yok
 *   OTS-03  kuru çalışma hiçbir şeyi değiştirmez; hesapları doğru ayırır
 *   OTS-04  korumalar: yanlış kimlik / kısa ad, varsayılan ofis, açık ofis, eksik / bozuk / eski / başka ofisin paketi, değişmiş veri, eski yedek,
 *           ödeme sağlayıcısında abonelik (iptal bildirimi, yeni bağ, sonraki başarısız / bekleyen çekim)
 *   OTS-05  veritabanı işlemi yarıda kesilirse hiçbir şey silinmez
 *   OTS-06  dosya silme yarıda kesilir, aynı komutla sürer; kayıt, dosya, logo ve yalnız bu ofisin hesabı gider
 *   OTS-07  öteki ofisin hiçbir satırı ve dosyası değişmez
 *   OTS-08  silme öteki ofisin kaydına dokunacaksa bütün işlem geri alınır
 *   OTS-09  veritabanı ile API ayrı kurulumsa iki betik de durur
 *   OTS-10  ödemesi olan ofis: kuru çalışma kalanı satır ve sütun adıyla söyler; silmeden sonra yalnız ödeme bilgisi kalır, kişi ve sağlayıcı izi gider
 *   OTS-11  saklanan ödeme bilgisi: süresi dolmadan silinmez, dolan satır tek tek gider, sonuncusuyla fatura bilgisi ve ofis satırı da silinir
 *   OTS-12  yalnız başarısız ödeme denemesi ya da tutarsız iptal kaydı olan ofisten hiçbir şey kalmaz
 *   OTS-13  tutarı yazılmamış ödeme satırı (elle dönem uzatma): ayrı sayılır, seçim yapılmadan silinmez; "sil" ve "sakla" ayrı ayrı uygulanır
 *   OTS-15  teslim paketinde uzatmanın yalnız geçerli değeri vardır; özgün değer, belge numarası, yazan, tür, düzeltme ve iade işlem kaydı yoktur;
 *           iadenin yalnız geçerli tutarı ve tarihi verilir, platform işleminin yapanı "KARAYS" yazar
 *   OTS-16  "Yalnız site ve ilan" kipinde okuma notu müşteri verisinden söz etmez
 *   OTS-17  ofisin üyesi olmayan kişinin kimlik numarası hiçbir tabloda pakete girmez; üyenin ve ayrılmış üyenin numarası, satır ve sütun sayısı aynen; silme geçer
 *   OTS-14  uzatma türü: geçerli türü ücretsiz olan kayıt ödeme sayılmaz ve kalmaz; havale tutarı, tarihi, numarası ve düzeltme zinciriyle
 *           seçimden bağımsız kalır; kişi ve neden kalmaz; aynı ofiste türsüz eski satır için soru sürer; süre ödeme tarihinden sayılır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kapsamiDogrula, katalogOku, teslimKarari } from '../../scripts/ofis-ortak.mjs';
import { makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, anahtarlar ve DB_URL tanımlı değil' : false;
const w = makeWorld('ofis');
const klasor = mkdtempSync(path.join(tmpdir(), 'ofis-teslim-'));
const sha = (x) => createHash('sha256').update(x).digest('hex');
const YEDEK = () => ['--yedek-no=yedek-1', `--yedek-tarihi=${new Date().toISOString()}`];

let vekil;
let vekilUrl;
let silmeKapali = false;
/** Doluysa API bu yanıtı verir: veritabanı ile API'nin ayrı kurulum olduğu durum */
let sahteYanit = null;
let A;
let B;
let paket;

/** Depo isteklerini yerel Supabase'e aktarır; `silmeKapali` iken dosya silme isteği 500 alır (yarıda kesilme) */
async function vekilAc() {
  const hedef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
  vekil = http.createServer((q, r) => {
    if (silmeKapali && q.method === 'DELETE' && q.url.startsWith('/storage/v1/object/')) {
      q.resume();
      r.writeHead(500, { 'content-type': 'application/json' }).end('{"statusCode":"500","error":"kesildi","message":"kesildi"}');
      return;
    }
    if (sahteYanit && q.url.startsWith(`/rest/v1/${sahteYanit.tablo}?`)) {
      q.resume();
      r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(sahteYanit.satirlar));
      return;
    }
    const y = http.request({ host: hedef.hostname, port: hedef.port, path: q.url, method: q.method, headers: { ...q.headers, host: hedef.host } }, (c) => {
      r.writeHead(c.statusCode, c.headers);
      c.pipe(r);
    });
    y.on('error', () => r.destroy());
    q.pipe(y);
  });
  await new Promise((resolve) => vekil.listen(0, '127.0.0.1', resolve));
  vekilUrl = `http://127.0.0.1:${vekil.address().port}`;
}

function kos(betik, args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [fileURLToPath(new URL(`../../scripts/${betik}.mjs`, import.meta.url)), ...args], { env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: vekilUrl }, cwd: klasor, maxBuffer: 1 << 26 }, (e, stdout, stderr) =>
      resolve({ kod: e ? e.code : 0, cikti: stdout + stderr }),
    );
  });
}
const kimlikli = (o) => [`--kisa-ad=${o.slug}`, `--kimlik=${o.id}`];
const teslimEt = async (o, isim) => {
  const cikti = path.join(klasor, isim);
  const r = await kos('ofis-teslim', [...kimlikli(o), `--cikti=${cikti}`]);
  assert.equal(r.kod, 0, r.cikti);
  return cikti;
};
/** Kurgudaki tek eksik dosya varsayılan olarak kabul edilir; `kabul` ile değiştirilir */
const sil = (o, p, kabul = ['--eksik-dosya-kabul=1']) => kos('ofis-sil', [...kimlikli(o), ...(p ? [`--paket=${p}`] : []), ...YEDEK(), ...kabul, '--gercekten-sil']);
const reddet = async (r, neden) => {
  const { kod, cikti } = await r;
  assert.equal(kod, 2, cikti);
  assert.match(cikti, neden);
};

/** Eski kovada iki ofisin birden gösterdiği dosya */
const ORTAK_YOL = `ofis-testi/ortak-${w.run}.webp`;
let ortakDosya;

async function yukle(kova, yol, tip, boy = 2048) {
  const icerik = randomBytes(boy);
  ok(await service.storage.from(kova).upload(yol, icerik, { contentType: tip }));
  return { kova, yol, sha256: sha(icerik) };
}

/** Bir ofisi her ana modülden kayıtla ve dosyalarla doldurur; metinler ofisin işaretini taşır */
async function doldur(o, kisi, isaret) {
  const id = Object.fromEntries(['ilan', 'medya', 'eskiMedya', 'musteri', 'talep', 'gorev', 'randevu', 'sunum', 'olcut', 'etiket'].map((k) => [k, randomUUID()]));
  const foto = `organizations/${o.id}/properties/${id.ilan}/images/${id.medya}`;
  const logo = `organizations/${o.id}/branding/logo-${randomBytes(8).toString('hex')}-600x200.png`;
  const eski = `ofis-testi/${id.eskiMedya}.webp`;
  const eposta = isaret.toLowerCase();
  o.dosyalar = [
    await yukle('media-originals', `${foto}/original`, 'image/jpeg'),
    await yukle('media', `${foto}/AbCdEfGh/w320.webp`, 'image/webp'),
    await yukle('branding', logo, 'image/png'),
    await yukle('property-images', eski, 'image/webp', 1), // eski kova yeni yüklemeye kapalı: en çok 1 bayt
  ];
  o.jeton = `jeton${randomBytes(20).toString('hex')}`;
  o.sirOzeti = randomBytes(32).toString('hex');
  o.kayit = id;
  psql(`
    begin;
    insert into public.properties (id, organization_id, title, description, listing_type, property_type_id, category, city_id, district_id, slug, reference_no, status, price, currency, created_by)
      select '${id.ilan}', '${o.id}', '${isaret} ilanı', 'Şömineli, ışıklı daire; ${isaret} açıklaması' || chr(10) || 'ikinci satır', 'sale', t.id, t.category, d.city_id, d.id, 'ilan-${id.ilan.slice(0, 8)}', '', 'published', 4500000.50, 'TRY', '${kisi}'
        from (select * from public.property_types where category = 'konut' order by id limit 1) t, (select * from public.districts order by id limit 1) d;
    insert into public.property_locations (property_id, organization_id, address, latitude, longitude, precision) values ('${id.ilan}', '${o.id}', '${isaret} sokağı 1', 39.947, 32.632, 'exact')
      on conflict (property_id) do update set address = excluded.address;
    insert into public.property_features (property_id, feature_id, organization_id) select '${id.ilan}', id, '${o.id}' from public.features order by id limit 2;
    insert into public.property_events (property_id, organization_id, event_type, session_hash) values ('${id.ilan}', '${o.id}', 'view', '${o.sirOzeti}');
    insert into public.media_assets (id, organization_id, property_id, kind, status, original_path, public_base, variant_widths, mime_type, byte_size, original_filename, sort_order, is_cover, created_by)
      values ('${id.medya}', '${o.id}', '${id.ilan}', 'property_photo', 'ready', '${foto}/original', '${foto}/AbCdEfGh', '{320}', 'image/jpeg', 2048, 'salon.jpg', 0, true, '${kisi}');
    insert into public.media_assets (id, organization_id, property_id, kind, status, legacy_path, sort_order) values ('${id.eskiMedya}', '${o.id}', '${id.ilan}', 'property_photo', 'ready', '${eski}', 1);
    insert into public.media_assets (organization_id, property_id, kind, status, original_path, public_base, sort_order) values ('${o.id}', '${id.ilan}', 'property_photo', 'ready', '${foto}-yok/original', '${foto}-yok/AbCdEfGh', 2);
    insert into public.media_assets (organization_id, property_id, kind, status, public_base, sort_order) values ('${o.id}', '${id.ilan}', 'property_photo', 'ready', '/demo/ornek', 3);
    insert into public.media_assets (organization_id, property_id, kind, status, legacy_path, sort_order) values ('${o.id}', '${id.ilan}', 'property_photo', 'ready', '${ORTAK_YOL}', 4);
    update public.properties set price = 4400000 where id = '${id.ilan}';
    insert into public.favorites (user_id, property_id, organization_id) values ('${kisi}', '${id.ilan}', '${o.id}');
    insert into public.customers (id, organization_id, full_name, phone, email, notes, source, assigned_to, created_by) values ('${id.musteri}', '${o.id}', '=1+1 ${isaret}', '0555 444 33 22', 'musteri-${eposta}@example.test', '${isaret} notu', 'manual', '${kisi}', '${kisi}');
    insert into public.customer_contacts (organization_id, customer_id, kind, value) values ('${o.id}', '${id.musteri}', 'email', 'ikinci-${eposta}@example.test');
    insert into public.customer_tags (id, organization_id, name) values ('${id.etiket}', '${o.id}', 'Etiket');
    insert into public.customer_tag_links (customer_id, tag_id, organization_id) values ('${id.musteri}', '${id.etiket}', '${o.id}');
    insert into public.leads (id, organization_id, customer_id, property_id, message, source, assigned_to, ip_hash, user_agent) values ('${id.talep}', '${o.id}', '${id.musteri}', '${id.ilan}', '${isaret} talebi', 'website', '${kisi}', '${o.sirOzeti}', 'tarayici-${o.sirOzeti}');
    insert into public.lead_activities (organization_id, lead_id, kind, body, created_by) values ('${o.id}', '${id.talep}', 'call', '${isaret} görüşmesi', '${kisi}');
    insert into public.appointments (id, organization_id, property_id, customer_id, lead_id, scheduled_at, status, note, assigned_to) values ('${id.randevu}', '${o.id}', '${id.ilan}', '${id.musteri}', '${id.talep}', now() + interval '1 day', 'confirmed', '${isaret} randevusu', '${kisi}');
    insert into public.tasks (id, organization_id, title, status, assigned_to, customer_id, property_id, appointment_id, created_by) values ('${id.gorev}', '${o.id}', '${isaret} görevi', 'open', '${kisi}', '${id.musteri}', '${id.ilan}', '${id.randevu}', '${kisi}');
    insert into public.collections (id, organization_id, customer_id, title, message, token, created_by) values ('${id.sunum}', '${o.id}', '${id.musteri}', '${isaret} sunumu', 'Merhaba', '${o.jeton}', '${kisi}');
    insert into public.collection_items (collection_id, property_id, organization_id, note) values ('${id.sunum}', '${id.ilan}', '${o.id}', 'ilk ilan');
    insert into public.collection_feedback (collection_id, property_id, organization_id, reaction) values ('${id.sunum}', '${id.ilan}', '${o.id}', 'like');
    insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day) values ('${o.id}', '${id.sunum}', '${id.ilan}', 'like', decode('${o.sirOzeti}', 'hex'), current_date);
    insert into public.collection_appointment_requests (id, organization_id, collection_id, property_id, contact_key, lead_id, event_day) values (gen_random_uuid(), '${o.id}', '${id.sunum}', '${id.ilan}', decode('${o.sirOzeti}', 'hex'), '${id.talep}', current_date);
    insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, budget_min, budget_max, created_by) values ('${id.olcut}', '${o.id}', '${id.musteri}', '${isaret} ölçütü', 'sale', 'konut', 1000000, 9000000, '${kisi}');
    insert into public.search_criteria_locations (criteria_id, organization_id, city_id) select '${id.olcut}', '${o.id}', city_id from public.properties where id = '${id.ilan}';
    insert into public.posts (organization_id, slug, title, body, cover_media_id, author_id) values ('${o.id}', 'yazi', '${isaret} yazısı', 'Gövde', '${id.medya}', '${kisi}');
    insert into public.pages (organization_id, key, title, body) values ('${o.id}', 'about', 'Hakkımızda', '${isaret} sayfası') on conflict (organization_id, key) do update set body = excluded.body;
    insert into public.region_pages (organization_id, slug, name, city_id, intro) select '${o.id}', 'bolge', 'Bölge', city_id, '${isaret} bölgesi' from public.properties where id = '${id.ilan}';
    ${psql("select to_regclass('public.missing_neighborhood_reports') is not null") === 't' ? `insert into public.missing_neighborhood_reports (organization_id, district_id, name, slug, property_id, created_by) select '${o.id}', d.id, '${isaret} mahalle', 'eksik-mahalle', p.id, '${o.u.sahip.id}' from public.properties p join lateral (select id from public.districts where city_id = p.city_id order by id limit 1) d on true where p.id = '${id.ilan}';` : ''}
    insert into public.redirects (organization_id, from_path, to_path, status_code) values ('${o.id}', '/eski', '/yeni', 301);
    insert into public.organization_domains (organization_id, hostname, created_by) values ('${o.id}', '${o.slug}.example.test', '${kisi}');
    insert into public.org_billing_profiles (organization_id, legal_name, tax_kind, tax_number, address_line, billing_email) values ('${o.id}', '${isaret} Emlak', 'vkn', '1234567890', 'Örnek Cadde 1', 'fatura@example.test');
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key) values ('${o.id}', '${kisi}', 'task_assigned', '${id.gorev}', 'ofis-testi-${id.gorev}');
    insert into public.platform_org_notes (organization_id, body) values ('${o.id}', 'PLATFORM-ICNOT-${o.sirOzeti}');
    insert into public.organization_member_invites (organization_id, email, full_name, role, token_hash, status, expires_at) values ('${o.id}', 'davet-${eposta}@example.test', 'Davetli Kişi', 'agent', '${o.sirOzeti}', 'pending', now() + interval '1 day');
    insert into public.privacy_erasure_ledger (organization_id, subject_type, subject_id, action) values ('${o.id}', 'customer', gen_random_uuid(), 'purge');
    insert into public.match_refresh_failures (organization_id, sqlstate) values ('${o.id}', '40001');
    insert into public.digest_prefs (user_id, organization_id, morning_digest) values ('${kisi}', '${o.id}', false) on conflict do nothing;
    insert into public.digest_runs (user_id, organization_id, local_date, status) values ('${kisi}', '${o.id}', current_date - 30, 'skipped');
    insert into public.lead_stage_events (organization_id, lead_id, changed_by) values ('${o.id}', '${id.talep}', '${kisi}');
    insert into public.match_events (organization_id, criteria_id, property_id) values ('${o.id}', '${id.olcut}', '${id.ilan}') on conflict do nothing;
    insert into public.match_event_history (organization_id, match_event_id, status, actor_id) select '${o.id}', id, 'new', '${kisi}' from public.match_events where criteria_id = '${id.olcut}';
    insert into public.notification_deliveries (organization_id, channel, event, lead_id, status, provider) values ('${o.id}', 'email', 'lead.created', '${id.talep}', 'skipped', 'sinama');
    insert into public.org_feature_grants (organization_id, feature_key, enabled, reason) select '${o.id}', key, false, 'PLATFORM-ICNOT-${o.sirOzeti}' from public.feature_catalog order by key limit 1;
    insert into public.organization_design_families (organization_id, family_id) values ('${o.id}', 'sinama') on conflict do nothing;
    insert into public.organization_invitations (organization_id, user_id, email, token_hash, expires_at) values ('${o.id}', '${kisi}', 'sahip-${eposta}@example.test', '${o.sirOzeti}', now() + interval '1 day');
    insert into public.organization_member_invite_sends (organization_id, email, email_key, ip_hash) values ('${o.id}', 'davet-${eposta}@example.test', 'davet-${eposta}', '${o.sirOzeti}');
    insert into public.organization_notification_settings (organization_id, emails) values ('${o.id}', '{bildirim@example.test}') on conflict do nothing;
    insert into public.property_parcels (property_id, organization_id, block_no, parcel_no) values ('${id.ilan}', '${o.id}', '101', '7') on conflict do nothing;
    insert into public.site_config_revisions (organization_id, version, config) values ('${o.id}', 1, '{}') on conflict do nothing;
    insert into public.organization_setup (organization_id) values ('${o.id}') on conflict do nothing;
    insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, changed_by) values ('${o.id}', '${id.olcut}', 1, 'created', '{}', '${kisi}');
    insert into public.task_events (organization_id, task_id, version, action, changed_by) values ('${o.id}', '${id.gorev}', 1, 'created', '${kisi}');
    insert into public.property_stats (property_id, organization_id, view_count) values ('${id.ilan}', '${o.id}', 3) on conflict (property_id) do update set view_count = 3;
    with n as (insert into public.location_anchors (organization_id, latitude, longitude, public_latitude, public_longitude) values ('${o.id}', 39.947, 32.632, 39.95, 32.63) returning id)
      insert into public.location_anchor_links (property_id, organization_id, anchor_id) select '${id.ilan}', '${o.id}', id from n on conflict (property_id) do nothing;
    update public.organization_settings set logo_url = '${logo}' where organization_id = '${o.id}';
    commit;`);
}

/** Betikten bağımsız özet: public şemasındaki her tablo, `kosul(ofisSutunu)` ile süzülmüş satırların sıralı metni */
function satirOzetleri(kosul, ofissiz) {
  const tablolar = psql(`select c.relname || ' ' || coalesce((select a.attname from pg_attribute a where a.attrelid = c.oid and a.attname in ('organization_id', 'org_id') and not a.attisdropped limit 1), '')
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`).split('\n').map((s) => s.split(' '));
  const parcalar = tablolar.map(([t, s]) => `select '${t}', count(*), md5(coalesce(string_agg(t::text, chr(10) order by t::text), '')) from public."${t}" t where ${t === 'organizations' ? kosul('t.id') : s ? kosul(`t.${s}`) : ofissiz(t)}`);
  return Object.fromEntries(psql(`${parcalar.join(' union all ')};`).split('\n').map((s) => [s.split('|')[0], s.split('|').slice(1).join('|')]));
}
/** Ofise başka tablo üzerinden bağlı iki tablonun koşulu; öteki tabloda null */
const dolayli = (t, o) =>
  t === 'property_public_prices' ? `t.property_id = '${o.kayit.ilan}'` : t === 'audit_platform_actors' ? `exists (select 1 from public.audit_logs a where a.id = t.audit_id and a.organization_id = '${o.id}')` : null;
const ofisOzeti = (o) => satirOzetleri((s) => `${s} = '${o.id}'`, (t) => dolayli(t, o) ?? 'false');
/** Ofis dışındaki her şey: öteki bütün ofislerin satırları ve ofissiz tablolar (silinen hesapların profili hariç) */
const disOzet = (o, giden) =>
  satirOzetleri((s) => `${s} <> '${o.id}'`, (t) => (dolayli(t, o) ? `not (${dolayli(t, o)})` : t === 'profiles' && giden.length ? `t.id not in ('${giden.join("', '")}')` : 'true'));
/** Ofissiz platform işlem kayıtları; silinen hesabın kimliği boşalabilir, satır ve öteki alanlar kalmalı */
const ofissizKayitlar = () => psql(`select count(*), md5(coalesce(string_agg((to_jsonb(t) - 'actor_id')::text, chr(10) order by t.id), '')) from public.audit_logs t where organization_id is null`);
const disDosyalar = (o) => psql(`select bucket_id || '/' || name || ' ' || coalesce(version, '') || ' ' || md5(coalesce(metadata::text, '')) from storage.objects where not starts_with(name, 'organizations/${o.id}/') and name <> '${o.dosyalar[3].yol}' order by 1`);
const hesapOzeti = (idler) => psql(`select id, md5(u::text) from auth.users u where id in (${idler.map((x) => `'${x}'`).join(', ')}) order by id`);
async function dosyaOzetleri(o) {
  const out = {};
  for (const d of o.dosyalar) {
    const { data, error } = await service.storage.from(d.kova).download(d.yol);
    out[`${d.kova}/${d.yol}`] = error ? null : sha(Buffer.from(await data.arrayBuffer()));
  }
  return out;
}
const dosyalari = (p) => readdirSync(p, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
const imzala = (p, degis) => {
  const icerik = JSON.parse(readFileSync(path.join(p, 'icerik.json'), 'utf8'));
  degis(icerik);
  const yazi = JSON.stringify(icerik);
  writeFileSync(path.join(p, 'icerik.json'), yazi);
  writeFileSync(path.join(p, 'icerik.json.sha256'), `${sha(yazi)}  icerik.json\n`);
};
const dolular = (ozetler) => Object.entries(ozetler).filter(([, v]) => !v.startsWith('0|')).map(([t]) => t);

/** extension_type geçişi uygulanmış mı (CI'da uygulanmış olmalı) */
function uzatmaSutunu() {
  const var_ = psql(`select to_regclass('public.subscription_extension_corrections') is not null`) === 't';
  if (!var_ && process.env.CI) throw new Error('CI: extension_type geçişi uygulanmamış');
  return var_;
}

/** listing_fields geçişi uygulanmış mı (CI'da uygulanmış olmalı) */
function ilanAlanlari() {
  const var_ = psql(`select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'energy_class'`) === '1';
  if (!var_ && process.env.CI) throw new Error('CI: listing_fields geçişi uygulanmamış');
  return var_;
}

/** Bekleyen geçişle gelen sütun var mı (CI'da uygulanmış olmalı) */
function sutunVar(tablo, sutun) {
  const var_ = psql(`select count(*) from information_schema.columns where table_schema = 'public' and table_name = '${tablo}' and column_name = '${sutun}'`) === '1';
  if (!var_ && process.env.CI) throw new Error(`CI: ${tablo}.${sutun} geçişi uygulanmamış`);
  return var_;
}

/** payment_refund geçişi uygulanmış mı (CI'da uygulanmış olmalı) */
function iadeTablosu() {
  const var_ = psql(`select to_regclass('public.subscription_extension_refunds') is not null`) === 't';
  if (!var_ && process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
  return var_;
}
/** Havalenin iade kaydı: her iade [özgün, ...düzeltmeler]; satır [tutar, gün, belge no] ya da null (geçersiz sayıldı) */
const iadeYaz = (ofis, olay, iadeler, yazan) => {
  for (const zincir of iadeler) {
    const no = randomUUID();
    for (const [s, x] of zincir.entries())
      psql(`insert into public.subscription_extension_refunds (organization_id, event_id, refund_id, seq, voided, amount, currency, refunded_on, document_no, reason, created_by)
        select '${ofis}', id, '${no}', ${s}, ${!x}, ${x ? `${x[0]}, 'TRY', '${x[1]}', ${x[2] ? `'${x[2]}'` : 'null'}` : 'null, null, null, null'}, ${s ? "'NEDEN iade'" : 'null'}, '${yazan}' from public.subscription_payment_events where provider_event_id = '${olay}'`);
  }
};

describe('OTS · ofis teslimi ve silinmesi', { skip }, () => {
  const isaret = {};
  before(async () => {
    await vekilAc();
    await w.start();
    A = await w.org('a', { sahip: 'owner', danisman: 'agent', ortak: 'agent', platform: 'agent', izli: 'agent', ekleyen: 'admin', ayrilan: 'agent', gecen: 'agent' });
    B = await w.org('b', { sahip: 'owner' });
    ortakDosya = await yukle('property-images', ORTAK_YOL, 'image/webp', 1);
    for (const [o, harf] of [[A, 'a'], [B, 'b']]) {
      o.slug = `ofistest-${w.run}-${harf}`;
      isaret[harf] = `ISARET${harf.toUpperCase()}${w.run}`;
      await doldur(o, harf === 'a' ? A.u.danisman.id : B.u.sahip.id, isaret[harf]);
    }
    B.dosyalar.push(ortakDosya);
    // Davetle gelip sonra çıkarılmış üye (ofise davet kaydıyla bağlı) ve hiçbir bağı kalmamış eski üye
    A.eskiDavetli = await w.user('a-eski');
    psql(`insert into public.organization_member_invites (organization_id, email, full_name, role, token_hash, status, expires_at, accepted_at, accepted_user_id)
      values ('${A.id}', '${A.eskiDavetli.email}', 'Eski Üye', 'agent', '${randomBytes(32).toString('hex')}', 'accepted', now(), now(), '${A.eskiDavetli.id}')`);
    ok(await service.from('organization_members').delete().eq('organization_id', A.id).eq('user_id', A.u.ayrilan.id));
    ok(await service.from('organization_members').insert({ organization_id: B.id, user_id: A.u.ortak.id, role: 'agent', status: 'active' }));
    // Ofisten çıkarılıp öteki ofise geçmiş kişi: elle silinecek hesap gibi gösterilmez
    ok(await service.from('organization_members').delete().eq('organization_id', A.id).eq('user_id', A.u.gecen.id));
    ok(await service.from('organization_members').insert({ organization_id: B.id, user_id: A.u.gecen.id, role: 'agent', status: 'active' }));
    // Yalnız öteki ofiste: ödeme kaydı silinecek ofisi durdurur (OTS-04), kuyruk satırı da bekleyen gerçek iş sayılır
    if (uzatmaSutunu())
      psql(`with e as (insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, extension_type) values ('${B.id}', 'manual', 'manual-ext-ofis-${B.id}', 'succeeded', 'free') returning id)
        insert into public.subscription_extension_corrections (organization_id, event_id, seq, extension_type, amount, currency, paid_on, reason) select '${B.id}', id, 1, 'bank_transfer', 10, 'TRY', '2026-01-02', 'B düzeltmesi' from e;`);
    if (iadeTablosu()) iadeYaz(B.id, `manual-ext-ofis-${B.id}`, [[[4, '2026-01-03']]], B.u.sahip.id);
    psql(`insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status) values ('${B.id}', 'elle', 'ofis-testi-${B.id}', 'succeeded');
      insert into public.media_file_queue (org_id, bucket, path, claimed_at) values ('${B.id}', 'media', 'organizations/${B.id}/bekleyen.webp', now());`);
    if (iadeTablosu()) psql(`insert into public.audit_logs (organization_id, actor_label, action) values ('${B.id}', 'Platform Kişisi', 'subscription.plan_set')`);
    psql(`update public.organization_members set created_by = '${A.u.ekleyen.id}' where organization_id = '${B.id}' and user_id = '${B.u.sahip.id}'`);
    psql(`update public.profiles set is_super_admin = true where id = '${A.u.platform.id}';
      insert into public.customers (organization_id, full_name, phone, created_by) values ('${B.id}', 'İzli kayıt', '0555 111 22 33', '${A.u.izli.id}');
      insert into public.audit_logs (organization_id, actor_id, action) values (null, '${A.u.danisman.id}', 'auth.login_success');`);
  });
  after(async () => {
    silmeKapali = false;
    sahteYanit = null;
    if (!missing) {
      for (const o of [A, B]) for (const d of o?.dosyalar ?? []) await service.storage.from(d.kova).remove([d.yol]);
      await w.stop();
      const idler = [A, B].filter(Boolean).map((o) => `'${o.id}'`);
      if (idler.length) psql(`delete from public.media_file_queue where org_id in (${idler.join(', ')});`);
    }
    vekil?.close();
    rmSync(klasor, { recursive: true, force: true });
  });

  test('OTS-01 · gerçek şemada kararsız tablo yok; teslim edilmeyen tablolar bilinen liste', async () => {
    const k = kapsamiDogrula(await katalogOku());
    const ofisli = psql(`select distinct table_name from information_schema.columns c where table_schema = 'public' and column_name in ('organization_id', 'org_id')
      and exists (select 1 from pg_class p where p.relnamespace = 'public'::regnamespace and p.relname = c.table_name and p.relkind in ('r', 'p')) order by 1`).split('\n');
    const kapsam = k.kapsam.map((t) => t.ad);
    assert.deepEqual(ofisli.filter((t) => !kapsam.includes(t)), []);
    assert.deepEqual(k.kapsam.filter((t) => t.tur === 'dolayli').map((t) => t.ad), [...(iadeTablosu() ? ['audit_platform_actors'] : []), 'property_public_prices']);
    // Yeni bir tablo bu listeye girerse karar bilinçli verilsin: ofise teslim edilmeyecek mi?
    assert.deepEqual(k.kapsam.filter((t) => !teslimKarari(t).dahil).map((t) => t.ad), [
      ...(iadeTablosu() ? ['audit_platform_actors'] : []),
      'digest_runs', 'location_anchor_links', 'location_anchors', 'match_refresh_failures', 'media_file_queue', 'organization_counters', 'organization_member_invite_sends', 'platform_org_notes', 'property_public_prices',
      ...(uzatmaSutunu() ? ['subscription_extension_corrections'] : []),
    ]);
  });

  test('OTS-02 · teslim paketi eksiksiz, okunur ve yalnız bu ofisin verisi', async () => {
    const ekAlan = ilanAlanlari();
    if (ekAlan) psql(`update public.properties set energy_class = 'yok', has_encumbrance = false, toilet_count = 2, transit_distance_m = 350 where id = '${A.kayit.ilan}'`);
    const medyaAlani = sutunVar('properties', 'tour_ref');
    if (medyaAlani) psql(`update public.properties set video_ref = 'youtube:abcdefghijk', tour_ref = 'matterport:abcdefghijk' where id = '${A.kayit.ilan}'`);
    const tekrarAlani = sutunVar('tasks', 'repeat_rule');
    if (tekrarAlani) psql(`update public.tasks set due_at = '2027-03-01T09:00:00Z', repeat_rule = 'weekly', repeat_until = '2027-06-30' where id = '${A.kayit.gorev}'`);
    const once = [ofisOzeti(A), ofisOzeti(B)];
    paket = await teslimEt(A, 'paket-acik');
    assert.deepEqual([ofisOzeti(A), ofisOzeti(B)], once, 'teslim yalnız okur');

    const icerik = JSON.parse(readFileSync(path.join(paket, 'icerik.json'), 'utf8'));
    assert.deepEqual([icerik.ofis.kimlik, icerik.ofis.kisa_ad], [A.id, A.slug]);
    for (const t of icerik.tablolar) {
      const bugun = Number(once[0][t.ad].split('|')[0]);
      const json = path.join(paket, 'json', `${t.ad}.json`);
      assert.equal(t.satir, bugun, t.ad);
      if (t.teslim) assert.equal(JSON.parse(readFileSync(json, 'utf8')).length, bugun, t.ad);
      else assert.ok(t.neden && !existsSync(json), t.ad);
    }
    const diskte = dosyalari(paket).map((f) => path.relative(paket, f)).filter((f) => !f.startsWith('icerik.json')).sort();
    assert.deepEqual(icerik.paket_dosyalari.map((d) => d.yol).sort(), diskte);
    for (const d of icerik.paket_dosyalari) assert.equal(sha(readFileSync(path.join(paket, d.yol))), d.sha256, d.yol);

    assert.equal(icerik.depo_dosyalari.length, 4);
    for (const d of A.dosyalar) {
      const p = icerik.depo_dosyalari.find((x) => x.kova === d.kova && x.yol === d.yol);
      assert.equal(sha(readFileSync(path.join(paket, p.paket_yolu))), d.sha256, d.yol);
    }
    assert.ok(icerik.depo_dosyalari.some((d) => /^fotograflar\/ilan-[^/]+\/01-[0-9a-f]{8}\.jpg$/.test(d.paket_yolu)));
    assert.ok(icerik.depo_dosyalari.some((d) => /^marka\/logo-/.test(d.paket_yolu)));
    const ortak = icerik.ortak_dosyalar;
    assert.deepEqual(ortak.map((d) => d.yol), [ORTAK_YOL], 'ortak dosya silinecekler listesinde değil, ayrı listede');
    assert.equal(sha(readFileSync(path.join(paket, ortak[0].paket_yolu))), ortakDosya.sha256, 'ortak dosyanın kopyası pakette');
    assert.equal(icerik.eksik_dosyalar.length, 1);
    assert.match(icerik.eksik_dosyalar[0].neden, /özgün dosya depoda yok/);
    assert.equal(icerik.uygulama_gorselleri.length, 1, 'uygulamanın örnek görseli eksik sayılmaz');

    const ilanlar = readFileSync(path.join(paket, 'okunur/ilanlar.csv'));
    assert.deepEqual([...ilanlar.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.match(ilanlar.toString(), new RegExp(`"Şömineli, ışıklı daire; ${isaret.a} açıklaması\nikinci satır"`));
    assert.match(ilanlar.toString(), /;39,947;32,632;/);
    // İsteğe bağlı bilgiler: sütunlar yoksa başlık yine durur, hücre boştur
    assert.match(ilanlar.toString(), /;Enerji kimlik sınıfı;İskân durumu;İpotek ya da haciz;Tuvalet;Hisse durumu;Pay;Payda;Ekili \/ dikili ürün;Durağa mesafe \(m\);Satış \/ kiralama tarihi;/);
    assert.match(ilanlar.toString(), /;Para birimi;Aidat;Aidat para birimi;Depozito;Depozito para birimi;/);
    assert.match(ilanlar.toString(), ekAlan ? /;Belge yok;;Yok;2;;;;;350;;/ : /;;;;;;;;;;/);
    assert.match(ilanlar.toString(), /;Fotoğraf sayısı;Video;Sanal tur;Site adresi;/);
    if (medyaAlani) assert.match(ilanlar.toString(), /;https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk;https:\/\/my\.matterport\.com\/show\/\?m=abcdefghijk;/);
    const gorevler = readFileSync(path.join(paket, 'okunur/gorevler.csv'), 'utf8');
    assert.match(gorevler, /;Son tarih;Tekrar;Tekrar bitişi;Öncelik;/);
    if (tekrarAlani) assert.match(gorevler, /;Her hafta;30\.06\.2027;/);
    for (const f of ['okunur/musteriler.csv', 'tablolar/customers.csv']) {
      const csv = readFileSync(path.join(paket, f), 'utf8');
      assert.match(csv, new RegExp(`'=1\\+1 ${isaret.a}`), f);
      assert.doesNotMatch(csv, /(^|;)"?=1/m, f);
    }
    for (const [f, yazi] of [['talepler', 'talebi'], ['gorusmeler', 'görüşmesi'], ['gorevler', 'görevi'], ['randevular', 'randevusu'], ['sunumlar', 'sunumu']])
      assert.match(readFileSync(path.join(paket, `okunur/${f}.csv`), 'utf8'), new RegExp(`${isaret.a} ${yazi}`), f);
    assert.equal(readFileSync(path.join(paket, 'okunur/uyeler.csv'), 'utf8').trim().split('\r\n').length, 7);

    assert.match(readFileSync(path.join(paket, 'OKU-BENI.txt'), 'utf8'), /Bu klasör müşterilerinizin kişisel verilerini içerir\./);
    const hepsi = dosyalari(paket).filter((f) => /\.(csv|json|txt)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
    const yasak = { 'sunum jetonu': A.jeton, özet: A.sirOzeti, 'öteki ofis': isaret.b, 'öteki ofis kimliği': B.id, 'servis anahtarı': process.env.SUPABASE_SERVICE_ROLE_KEY, 'parola özeti': '$2a$', 'iç not': 'PLATFORM-ICNOT' };
    for (const [ne, deger] of Object.entries(yasak)) assert.ok(!hepsi.includes(deger), `pakette olmamalı: ${ne}`);
    assert.equal(statSync(paket).mode & 0o077, 0);
    assert.deepEqual(readdirSync(klasor), ['paket-acik'], 'yarım klasör kalmaz');

    const ikinci = await kos('ofis-teslim', [...kimlikli(A), `--cikti=${paket}`]);
    assert.equal(ikinci.kod, 2, 'var olan paketin üstüne yazılmaz');
  });

  test('OTS-16 · "Yalnız site ve ilan" kipindeki ofisin okuma notu müşteri verisinden söz etmez', async (t) => {
    if (psql(`select to_regprocedure('public.public_site_only(uuid)') is not null`) !== 't') {
      if (process.env.CI) throw new Error('CI: site_only geçişi uygulanmamış');
      return t.skip('site_only (bekleyen) bu veritabanında uygulanmamış');
    }
    const o = await w.org('kipli', { sahip: 'owner' });
    o.slug = `ofistest-${w.run}-kipli`;
    ok(await service.from('org_feature_grants').insert({ organization_id: o.id, feature_key: 'org.site_only', enabled: true, reason: 'Teslim testi' }));
    const paket = path.join(klasor, 'paket-kipli');
    const r = await kos('ofis-teslim', [...kimlikli(o), `--cikti=${paket}`]);
    assert.equal(r.kod, 0, r.cikti);
    const not = readFileSync(path.join(paket, 'OKU-BENI.txt'), 'utf8');
    assert.match(not, /Bu klasör ofisinizin kayıtlarını ve üyelerinizin kişisel verilerini içerir\./);
    assert.doesNotMatch(not, /müşterilerinizin/);
    rmSync(paket, { recursive: true, force: true });
  });

  test('OTS-03 · kuru çalışma sayar, engelleri yazar, hiçbir şeyi değiştirmez', async () => {
    const once = [ofisOzeti(A), disOzet(A, []), await dosyaOzetleri(A)];
    const r = await kos('ofis-sil', kimlikli(A));
    assert.equal(r.kod, 0, r.cikti);
    assert.match(r.cikti, /KURU ÇALIŞMA/);
    assert.match(r.cikti, /customers: 1\n/);
    assert.match(r.cikti, /Silinecek dosyalar: 4 /);
    assert.match(r.cikti, /Silinecek hesaplar: 3\n/); // sahip + danışman + davetle gelmiş eski üye
    assert.match(r.cikti, new RegExp(`${A.eskiDavetli.id} · eski üye`));
    assert.match(r.cikti, new RegExp(`${A.u.ayrilan.id} · eski üye, ofise bağı kalmamış`));
    assert.match(r.cikti, new RegExp(`${A.u.gecen.id} · eski üye, bugün başka ofise üye`));
    assert.match(r.cikti, new RegExp(`${A.u.ekleyen.id} · başka ofisin kaydında izi var`));
    assert.match(r.cikti, /Ortak dosya, silinmez: 1\n/);
    assert.match(r.cikti, new RegExp(`${A.u.ortak.id} · başka ofise üye`));
    assert.match(r.cikti, new RegExp(`${A.u.platform.id} · platform yöneticisi`));
    assert.match(r.cikti, new RegExp(`${A.u.izli.id} · başka ofisin kaydında izi var`));
    assert.match(r.cikti, /Kapatıldı/);
    assert.match(r.cikti, /--paket/);
    assert.match(r.cikti, /--yedek-no/);
    assert.ok(!r.cikti.includes(A.u.danisman.email), 'e-posta maskeli yazılır');
    assert.deepEqual([ofisOzeti(A), disOzet(A, []), await dosyaOzetleri(A)], once);
  });

  test('OTS-04 · korumalar: koşullardan biri eksikse hiçbir şey silinmez', async () => {
    const kopya = (isim) => {
      const p = path.join(klasor, isim);
      cpSync(paket, p, { recursive: true });
      return p;
    };
    await reddet(sil(A, paket), /Kapatıldı/);
    ok(await service.from('organizations').update({ status: 'cancelled' }).eq('id', A.id));
    await reddet(sil(A, paket), /veri paketten farklı/); // kapatma teslimden sonra yapıldı
    paket = await teslimEt(A, 'paket');
    const once = [ofisOzeti(A), await dosyaOzetleri(A)];

    // Aynı boyda ama başka içerikte dosya: sayı ve boyut eşit olsa da fark edilir
    ok(await service.storage.from('branding').upload(A.dosyalar[2].yol, randomBytes(2048), { contentType: 'image/png', upsert: true }));
    await reddet(sil(A, paket), /dosyalar: 2 fark/);
    paket = await teslimEt(A, 'paket-2');
    once[1] = await dosyaOzetleri(A);

    for (const kabul of [[], ['--eksik-dosya-kabul=0'], ['--eksik-dosya-kabul=2'], ['--eksik-dosya-kabul=evet']]) await reddet(sil(A, paket, kabul), /--eksik-dosya-kabul=1/);
    const kuru = await kos('ofis-sil', [...kimlikli(A), `--paket=${paket}`, ...YEDEK()]);
    assert.doesNotMatch(kuru.cikti, /Engel yok/);
    assert.match(kuru.cikti, /1 dosya pakette yok/);

    await reddet(sil({ ...A, id: B.id }, paket), /aynı ofisi göstermiyor/);
    await reddet(sil({ ...A, slug: B.slug }, paket), /aynı ofisi göstermiyor/);
    await reddet(sil({ ...A, id: randomUUID() }, paket), /paket geçerli değil/);
    await reddet(sil({ ...A, id: randomUUID() }), /ofis yok/);
    await reddet(sil(A), /--paket/);
    await reddet(sil(A, path.join(klasor, 'yok')), /icerik\.json/);
    const [varsayilan] = psql('select id, slug from public.organizations where is_default').split('\n').map((s) => s.split('|'));
    assert.ok(varsayilan?.[1], 'varsayılan ofis bekleniyor (referans verisi)');
    await reddet(sil({ id: varsayilan[0], slug: varsayilan[1] }, paket), /varsayılan ofis silinemez/);

    const bozuk = kopya('bozuk');
    writeFileSync(path.join(bozuk, 'okunur/ilanlar.csv'), 'x');
    await reddet(sil(A, bozuk), /bozuk dosya: okunur\/ilanlar\.csv/);
    const eksik = kopya('eksik');
    rmSync(path.join(eksik, 'json/customers.json'));
    await reddet(sil(A, eksik), /eksik dosya: json\/customers\.json/);
    const eski = kopya('eski');
    imzala(eski, (i) => (i.hazirlanma = new Date(Date.now() - 25 * 3_600_000).toISOString()));
    await reddet(sil(A, eski), /24 saatten eski/);
    const eksikSayim = kopya('eksik-sayim');
    imzala(eksikSayim, (i) => (i.tablolar.find((t) => t.ad === 'customers').satir = 0));
    await reddet(sil(A, eksikSayim), /customers: pakette 0, bugün 1/);
    await reddet(sil(A, await teslimEt(B, 'oteki')), /başka bir ofise ait/);
    await reddet(kos('ofis-sil', [...kimlikli(A), `--paket=${paket}`, '--yedek-no=1', `--yedek-tarihi=${new Date(Date.now() - 25 * 3_600_000).toISOString()}`, '--gercekten-sil']), /yedek 24 saatten eski/);

    const paketAni = new Date(JSON.parse(readFileSync(path.join(paket, 'icerik.json'), 'utf8')).hazirlanma);
    await reddet(kos('ofis-sil', [...kimlikli(A), `--paket=${paket}`, '--yedek-no=1', `--yedek-tarihi=${new Date(paketAni - 1000).toISOString()}`, '--eksik-dosya-kabul=1', '--gercekten-sil']), /yedek paketten eski/);

    // Sağlayıcı bağı dururken silme her durumda durur: iptal olayı hangi sağlayıcı aboneliğine ait olduğunu taşımaz, bu yüzden kapıyı açamaz
    const abonelik = psql(`select row_to_json(t) from public.subscriptions t where organization_id = '${A.id}'`);
    const { id: aboneId, updated_at: aboneAni } = JSON.parse(abonelik);
    const DURUM = { payment_succeeded: 'succeeded', payment_failed: 'failed', payment_pending: 'pending', subscription_cancelled: 'cancelled' };
    const olay = (tur, saat) =>
      psql(`insert into public.subscription_payment_events (organization_id, subscription_id, provider, provider_event_id, status, kind, occurred_at)
        values ('${A.id}', '${aboneId}', 'deneme', '${randomUUID()}', '${DURUM[tur]}', '${tur}', now() - interval '${saat} hours')`);
    const bagla = (ref, durum) => psql(`update public.subscriptions set billing_provider = 'deneme', provider_subscription_ref = ${ref ? `'${ref}-${A.id}'` : 'null'}, status = '${durum}' where id = '${aboneId}'`);
    const etkin = async () => /ödeme sağlayıcısında aboneliği var/.test((await kos('ofis-sil', kimlikli(A))).cikti);
    assert.equal(await etkin(), false);
    bagla('ref1', 'cancelled');
    await reddet(sil(A, paket), /ödeme sağlayıcısında aboneliği var/);
    olay('payment_succeeded', 9);
    olay('subscription_cancelled', 8);
    assert.equal(await etkin(), true, 'iptal bildirimi tek başına yetmez; bağ duruyor');
    bagla('ref2', 'active');
    assert.equal(await etkin(), true, 'eski aboneliğin iptali yeni aboneliği iptal edilmiş saydırmaz');
    olay('payment_failed', 7);
    assert.equal(await etkin(), true, 'iptalden sonra başarısız çekim');
    olay('payment_pending', 6);
    assert.equal(await etkin(), true, 'iptalden sonra bekleyen çekim');
    await reddet(sil(A, paket), /ödeme sağlayıcısında aboneliği var/);
    bagla(null, 'cancelled');
    assert.equal(await etkin(), false, 'bağ elle kaldırılınca bu engel kalkar');
    const sonKayit = JSON.parse(readFileSync(path.join(paket, 'json/audit_logs.json'), 'utf8')).reduce((m, x) => Math.max(m, x.id), 0);
    psql(`begin; set local session_replication_role = replica; delete from public.subscription_payment_events where organization_id = '${A.id}';
      update public.subscriptions set billing_provider = 'manual', provider_subscription_ref = null, status = 'active', updated_at = '${aboneAni}' where id = '${aboneId}';
      delete from public.audit_logs where organization_id = '${A.id}' and id > ${sonKayit}; commit;`);
    assert.equal(psql(`select row_to_json(t) from public.subscriptions t where organization_id = '${A.id}'`), abonelik);

    psql(`update public.site_configs set maintenance_message = 'organizations/${A.id}/branding/x.png' where organization_id = '${B.id}'`);
    await reddet(sil(A, paket), /başka ofisin kaydı bu ofisin dosyasını gösteriyor: site_configs/);
    psql(`update public.site_configs set maintenance_message = null where organization_id = '${B.id}'`);

    assert.deepEqual([ofisOzeti(A), await dosyaOzetleri(A)], once);
  });

  test('OTS-09 · veritabanı ile API ayrı kurulumsa iki betik de durur; ofis kaydı yokken sürdürme de', async () => {
    const once = [ofisOzeti(A), await dosyaOzetleri(A)];
    const yok = { ...A, id: randomUUID() };
    const yokPaketi = path.join(klasor, 'yok-paketi');
    cpSync(paket, yokPaketi, { recursive: true });
    imzala(yokPaketi, (i) => (i.ofis.kimlik = yok.id));
    const [vid] = psql('select id from public.organizations where is_default').split('\n');
    try {
      for (const sahte of [
        { tablo: 'organizations', satirlar: [{ id: randomUUID(), created_at: '2026-01-01T00:00:00+00:00' }] },
        { tablo: 'organizations', satirlar: [{ id: vid, created_at: '2020-01-01T00:00:00+00:00' }] },
        { tablo: 'organizations', satirlar: [] },
        { tablo: 'audit_logs', satirlar: [{ id: 999999999999, created_at: '2026-01-01T00:00:00+00:00' }] },
      ]) {
        sahteYanit = sahte;
        const cikti = path.join(klasor, 'ayri-kurulum');
        for (const r of [await kos('ofis-teslim', [...kimlikli(A), `--cikti=${cikti}`]), await sil(A, paket), await kos('ofis-sil', kimlikli(A)), await sil(yok, yokPaketi)]) {
          assert.equal(r.kod, 2, r.cikti);
          assert.match(r.cikti, /aynı kurulum/);
        }
        assert.ok(!existsSync(cikti));
      }
    } finally {
      sahteYanit = null;
    }
    assert.deepEqual([ofisOzeti(A), await dosyaOzetleri(A)], once);
  });

  test('OTS-05 · veritabanı işlemi yarıda kesilirse hepsi geri alınır', async () => {
    const hesaplar = Object.values(A.u).map((u) => u.id);
    const once = [ofisOzeti(A), await dosyaOzetleri(A), hesapOzeti(hesaplar)];
    // Başka bir oturum ofisin bir satırını tutar: silme kilitte bekler, süre dolunca düşer
    const tutan = spawn('psql', [process.env.DB_URL, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const tuttu = new Promise((resolve) => tutan.stdout.once('data', resolve));
    tutan.stdin.write(`begin; select id from public.customers where id = '${A.kayit.musteri}' for update;\n`);
    await tuttu;
    const r = await sil(A, paket);
    tutan.stdin.end('rollback;\n');
    await new Promise((resolve) => tutan.on('close', resolve));
    assert.equal(r.kod, 2, r.cikti);
    assert.match(r.cikti, /lock timeout/);
    assert.deepEqual([ofisOzeti(A), await dosyaOzetleri(A), hesapOzeti(hesaplar)], once);
    assert.equal(JSON.parse(readFileSync(`${paket}.silme-tutanagi.json`, 'utf8')).durum, 'başladı');
  });

  test('OTS-08 · silme öteki ofisin tek alanını bile değiştirecekse işlem geri alınır', async () => {
    // Bozuk veri benzetimi (tetikleyiciler kapalı): öteki ofisin yazısı bu ofisin görselini kapak yapmış; silme o alanı boşaltırdı
    const kapak = (medya) => psql(`set session_replication_role = replica; update public.posts set cover_media_id = '${medya}' where organization_id = '${B.id}'`);
    kapak(A.kayit.medya);
    const once = [ofisOzeti(A), ofisOzeti(B), await dosyaOzetleri(A)];
    const r = await sil(A, paket);
    assert.equal(r.kod, 2, r.cikti);
    assert.match(r.cikti, /silme başka kayıtları da değiştiriyordu: posts/);
    assert.deepEqual([ofisOzeti(A), ofisOzeti(B), await dosyaOzetleri(A)], once);
    kapak(B.kayit.medya);
  });

  test('OTS-06/07 · dosya adımı kesilir, aynı komut sürdürür; öteki ofislerin hiçbir kaydı ve dosyası değişmez', async () => {
    const giden = [A.u.sahip.id, A.u.danisman.id, A.eskiDavetli.id];
    const kalanHesaplar = [A.u.ortak.id, A.u.platform.id, A.u.izli.id, A.u.ekleyen.id, A.u.ayrilan.id, B.u.sahip.id];
    const resim = async () => ({ dis: disOzet(A, giden), ofissiz: ofissizKayitlar(), b: ofisOzeti(B), dosyaB: await dosyaOzetleri(B), depo: disDosyalar(A), hesap: hesapOzeti(kalanHesaplar) });
    const once = await resim();
    // Boş tabloda "değişmedi" bir şey kanıtlamaz: öteki ofisin her tablosunda kayıt olmalı
    const ofisTablolari = kapsamiDogrula(await katalogOku()).kapsam.map((t) => t.ad);
    assert.deepEqual(ofisTablolari.filter((t) => !dolular(once.b).includes(t)), []);
    assert.ok(Object.values(once.dosyaB).every(Boolean));

    silmeKapali = true;
    const ilk = await sil(A, paket);
    assert.equal(ilk.kod, 3, ilk.cikti);
    assert.match(ilk.cikti, /yalnız BEYANDIR/);
    assert.match(ilk.cikti, /4 dosya kaldı/);
    assert.deepEqual(dolular(ofisOzeti(A)), ['media_file_queue'], 'yalnız dosya kuyruğu kalır');
    assert.ok(Object.values(await dosyaOzetleri(A)).every(Boolean), 'dosyalar henüz duruyor');
    const kuru = await kos('ofis-sil', [...kimlikli(A), `--paket=${paket}`]);
    assert.equal(kuru.kod, 0, kuru.cikti);
    assert.match(kuru.cikti, /yarıda kalan silme/);

    silmeKapali = false;
    const devam = await sil(A, paket);
    assert.equal(devam.kod, 0, devam.cikti);
    assert.ok(Object.values(await dosyaOzetleri(A)).every((v) => v === null), 'fotoğraf, logo ve eski kovadaki dosya silindi');
    assert.equal(psql(`select count(*) from storage.objects where starts_with(name, 'organizations/${A.id}/')`), '0');
    assert.deepEqual(dolular(ofisOzeti(A)), [], 'hiçbir tabloda kayıt kalmadı');
    assert.equal(psql(`select count(*) from auth.users where id in ('${giden.join("', '")}')`), '0');
    assert.equal(psql(`select count(*) from auth.identities where user_id in ('${giden.join("', '")}')`), '0');
    assert.deepEqual(await resim(), once);

    const tutanak = JSON.parse(readFileSync(`${paket}.silme-tutanagi.json`, 'utf8'));
    assert.equal(tutanak.durum, 'tamamlandı');
    assert.equal(tutanak.kayitlar.customers, 1);
    assert.equal(tutanak.yedek_beyani.dogrulandi, false);
    assert.deepEqual([...tutanak.silinen_hesaplar].sort(), [...giden].sort());

    const yine = await sil(A, paket);
    assert.equal(yine.kod, 0, 'yinelemek zararsızdır');
    assert.deepEqual(await resim(), once);
  });

  /** Ödeme satırları, fatura bilgisi ve sağlayıcı izleriyle silinecek bir ofis daha */
  async function odemeliOfis(harf, odemeler) {
    const o = await w.org(harf, { sahip: 'owner', danisman: 'agent' });
    o.slug = `ofistest-${w.run}-${harf}`;
    o.isaret = `ISARET${harf.toUpperCase()}${w.run}`;
    await doldur(o, o.u.danisman.id, o.isaret);
    const abone = psql(`select id from public.subscriptions where organization_id = '${o.id}'`);
    for (const [tur, durum, tutar, yil] of odemeler)
      psql(`insert into public.subscription_payment_events (organization_id, subscription_id, provider, provider_event_id, status, kind, amount, currency, period_end, occurred_at, payload_sha256, created_by)
        values ('${o.id}', '${abone}', 'deneme', 'SAGLAYICI-${o.isaret}-${randomUUID()}', '${durum}', ${tur ? `'${tur}'` : 'null'}, ${tutar}, 'TRY', '${yil}-12-20T00:00:00Z', '${yil}-12-31T21:30:00Z', '${randomBytes(32).toString('hex')}', '${o.u.sahip.id}')`);
    ok(await service.from('organizations').update({ status: 'cancelled' }).eq('id', o.id));
    return o;
  }
  const oku = (sql) => psql(sql).split('\n').filter(Boolean).map((x) => JSON.parse(x));

  test('OTS-10/11 · ödemesi olan ofiste yalnız ödeme bilgisi kalır; süresi dolunca o da silinir', async () => {
    // occurred_at yılın son günü 21:30 UTC: Türkiye saatiyle ertesi yılın kaydıdır
    const D = await odemeliOfis('d', [['payment_succeeded', 'succeeded', 1200.5, 2024], ['refund', 'cancelled', 200, 2024], ['payment_failed', 'failed', 1200.5, 2024], ['payment_pending', 'pending', 1200.5, 2024], ['subscription_cancelled', 'cancelled', 'null', 2024], [null, 'succeeded', 900, 2024]]);
    const odemeler = () => oku(`select to_jsonb(t) from public.subscription_payment_events t where organization_id = '${D.id}' order by id`);
    const p = await teslimEt(D, 'paket-odemeli');
    const giden = [D.u.sahip.id, D.u.danisman.id];
    const resim = async () => ({ dis: disOzet(D, giden), ofissiz: ofissizKayitlar(), b: ofisOzeti(B), dosyaB: await dosyaOzetleri(B), depo: disDosyalar(D) });
    const once = await resim();
    const odemeOnce = odemeler().filter((x) => x.status === 'succeeded' || x.kind === 'refund');
    assert.equal(odemeOnce.length, 3);

    const kuru = await kos('ofis-sil', [...kimlikli(D), `--paket=${p}`, ...YEDEK(), '--eksik-dosya-kabul=1']);
    assert.equal(kuru.kod, 0, kuru.cikti);
    assert.match(kuru.cikti, /Engel yok/);
    assert.match(kuru.cikti, /KALACAK ödeme bilgisi/);
    assert.match(kuru.cikti, /subscription_payment_events: 3 satır\n\s+kalan sütun: id .*amount \(tutar\).*\n\s+yer tutucu yazılan: provider_event_id\n\s+silinen sütun: subscription_id, created_by, payload_sha256\n/);
    assert.match(kuru.cikti, /org_billing_profiles: 1 satır\n\s+kalan sütun: .*tax_number.*\n\s+yer tutucu yazılan: billing_email\n\s+silinen sütun: updated_by/);
    assert.match(kuru.cikti, /organizations: 1 satır\n\s+kalan sütun: id /);
    // "Silinecek kayıtlar" saklanacak satırları içermez: 6 olaydan 3'ü, faturanın ve ofis satırının hiçbiri
    const silinecek = /Silinecek kayıtlar:\n([^]*?)\n {2}toplam (\d+) kayıt/.exec(kuru.cikti);
    const sayilar = Object.fromEntries(silinecek[1].split('\n').map((x) => x.trim().split(': ')).map(([t, n]) => [t, Number(n)]));
    assert.equal(sayilar.subscription_payment_events, 3);
    assert.ok(!('org_billing_profiles' in sayilar) && !('organizations' in sayilar), silinecek[1]);
    assert.equal(Object.values(sayilar).reduce((a, n) => a + n, 0), Number(silinecek[2]));
    assert.equal(Object.values(ofisOzeti(D)).reduce((a, x) => a + Number(x.split('|')[0]), 0), Number(silinecek[2]) + 5, 'silinecek + kalacak = ofisteki bütün kayıtlar');
    assert.deepEqual(await resim(), once);

    silmeKapali = true;
    const ilk = await sil(D, p);
    assert.equal(ilk.kod, 3, ilk.cikti);
    silmeKapali = false;
    const devam = await sil(D, p);
    assert.equal(devam.kod, 0, devam.cikti);
    assert.match(devam.cikti, /yalnız saklanan ödeme bilgisi duruyor/);
    assert.deepEqual(await resim(), once, 'öteki ofislerin hiçbir kaydı ve dosyası değişmedi');
    assert.ok(Object.values(await dosyaOzetleri(D)).every((v) => v === null));
    assert.equal(psql(`select count(*) from auth.users where id in ('${giden.join("', '")}')`), '0');

    assert.deepEqual(dolular(ofisOzeti(D)), ['org_billing_profiles', 'organizations', 'subscription_payment_events'], 'başka hiçbir tabloda satır yok');
    const [kabuk] = oku(`select to_jsonb(t) from public.organizations t where id = '${D.id}'`);
    assert.equal(kabuk.slug, `saklanan-${D.id.replaceAll('-', '').slice(0, 12)}`);
    assert.deepEqual([kabuk.name, kabuk.status, kabuk.is_default], ['Saklanan ödeme kaydı', 'cancelled', false]);
    assert.deepEqual(odemeler(), odemeOnce.map((x) => ({ ...x, provider_event_id: `saklanan-${x.id}`, subscription_id: null, created_by: null, payload_sha256: null })));
    const [fatura] = oku(`select to_jsonb(t) from public.org_billing_profiles t where organization_id = '${D.id}'`);
    assert.deepEqual([fatura.legal_name, fatura.tax_kind, fatura.tax_number, fatura.address_line, fatura.billing_email, fatura.updated_by], [`${D.isaret} Emlak`, 'vkn', '1234567890', 'Örnek Cadde 1', 'silindi@silindi.invalid', null]);
    // Ofisin adı, kişiler ve sağlayıcı kimlikleri hiçbir tabloda yok (fatura unvanı dışında)
    const tablolar = psql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and relname <> 'org_billing_profiles'`).split('\n');
    const iz = psql(tablolar.map((t) => `select '${t}' where exists (select 1 from public."${t}" x where x::text ~* '${D.isaret}|${D.u.sahip.email}|${D.slug}')`).join(' union all '));
    assert.equal(iz, '');
    const tutanak = JSON.parse(readFileSync(`${p}.silme-tutanagi.json`, 'utf8'));
    assert.deepEqual(tutanak.saklanan_odeme_bilgisi.map((x) => [x.tablo, x.satir]), [['organizations', 1], ['subscription_payment_events', 3], ['org_billing_profiles', 1]]);

    // Saklanan kayıt yeniden "ofis" gibi teslim edilemez ve silinemez
    const kabukOfis = { id: D.id, slug: kabuk.slug };
    for (const r of [await kos('ofis-teslim', [...kimlikli(kabukOfis), `--cikti=${path.join(klasor, 'kabuk')}`]), await kos('ofis-sil', kimlikli(kabukOfis))]) {
      assert.equal(r.kod, 2, r.cikti);
      assert.match(r.cikti, /yalnız saklanan ödeme kaydı duruyor/);
    }

    // OTS-11: liste, süre ve silme
    const saklanan = (...args) => kos('ofis-saklanan', args);
    const liste = await saklanan();
    assert.equal(liste.kod, 0, liste.cikti);
    assert.match(liste.cikti, new RegExp(`${kabuk.slug} · ${D.id} .* 3 ödeme satırı`));
    assert.match(liste.cikti, /2025 yılının kaydı · 5 yıl: 2030-12-31 · 10 yıl: 2035-12-31/);
    assert.ok(!liste.cikti.includes(D.isaret) && !liste.cikti.includes('1234567890'), 'liste fatura bilgisini yazmaz');
    const durdu = async (neden, ...args) => {
      const r = await saklanan(...args);
      assert.equal(r.kod, 2, r.cikti);
      assert.match(r.cikti, neden);
    };
    await durdu(/toplu silme yoktur/, '--gercekten-sil');
    await durdu(/--saklama-yili/, ...kimlikli(kabukOfis), '--gercekten-sil');
    await durdu(/--saklama-yili/, ...kimlikli(kabukOfis), '--saklama-yili=1', '--gercekten-sil');
    await durdu(/saklanan kaydı değil/, ...kimlikli(B), '--saklama-yili=5', '--gercekten-sil');
    await durdu(/saklanan ödeme kaydı yok/, '--kisa-ad=saklanan-000000000000', '--kimlik=00000000-0000-4000-8000-000000000000', '--saklama-yili=5', '--gercekten-sil');
    await durdu(/süresi dolan satır yok/, ...kimlikli(kabukOfis), '--saklama-yili=5', '--gercekten-sil');
    assert.equal(odemeler().length, 3);

    // Bir satır 5 yılını doldurur, 10 yılını doldurmaz
    const eskit = (id, y) => psql(`update public.subscription_payment_events set occurred_at = occurred_at - make_interval(years => ${y}) where id = '${id}'`);
    const [ilkSatir, ...ote] = odemeOnce;
    eskit(ilkSatir.id, 8);
    await durdu(/süresi dolan satır yok/, ...kimlikli(kabukOfis), '--saklama-yili=10', '--gercekten-sil');
    const once2 = [ofisOzeti(D), await resim()];
    const kuru2 = await saklanan(...kimlikli(kabukOfis), '--saklama-yili=5');
    assert.match(kuru2.cikti, /dolan 1 satır silinecek; 2 satır, fatura bilgisi ve ofis satırı kalacak/);
    assert.deepEqual([ofisOzeti(D), await resim()], once2, 'kuru çalışma değiştirmez');
    const kismi = await saklanan(...kimlikli(kabukOfis), '--saklama-yili=5', '--gercekten-sil');
    assert.equal(kismi.kod, 0, kismi.cikti);
    assert.deepEqual(odemeler().map((x) => x.id), ote.map((x) => x.id));
    assert.ok(dolular(ofisOzeti(D)).includes('org_billing_profiles'));
    for (const x of ote) eskit(x.id, 12);
    const son = await saklanan(...kimlikli(kabukOfis), '--saklama-yili=10', '--gercekten-sil');
    assert.equal(son.kod, 0, son.cikti);
    assert.deepEqual(dolular(ofisOzeti(D)), [], 'hiçbir şey kalmadı');
    assert.deepEqual(await resim(), once);
  });

  test('OTS-12 · para hareketi yoksa hiçbir şey kalmaz', async () => {
    const E = await odemeliOfis('e', [['payment_failed', 'failed', 10, 2025], ['payment_pending', 'pending', 10, 2025], [null, 'cancelled', 'null', 2025]]);
    const p = await teslimEt(E, 'paket-basarisiz');
    const giden = [E.u.sahip.id, E.u.danisman.id];
    const once = disOzet(E, giden);
    const r = await sil(E, p);
    assert.equal(r.kod, 0, r.cikti);
    assert.match(r.cikti, /Saklanacak ödeme kaydı yok/);
    assert.deepEqual(dolular(ofisOzeti(E)), []);
    assert.deepEqual(disOzet(E, giden), once);
  });

  test('OTS-13 · tutarı yazılmamış ödeme satırı ayrı sayılır; ne olacağı seçilmeden silinmez', async () => {
    for (const [harf, secim, odemeler] of [['f', 'sil', []], ['h', 'sil', [['payment_succeeded', 'succeeded', 500, 2025]]], ['g', 'sakla', []]]) {
      const F = await odemeliOfis(harf, odemeler);
      // Konsoldaki elle dönem uzatmanın yazdığı satırın aynısı: tutar ve para birimi boş
      const { data, error } = await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: `manual-ext-${randomUUID()}`, p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: F.id, p_period_end: new Date(Date.now() + 40 * 864e5).toISOString() });
      assert.equal(error, null);
      assert.equal(data, 'applied');
      const p = await teslimEt(F, `paket-tutarsiz-${harf}`);
      const giden = [F.u.sahip.id, F.u.danisman.id];
      const once = [disOzet(F, giden), ofisOzeti(F)];

      const kuru = await kos('ofis-sil', [...kimlikli(F), `--paket=${p}`, ...YEDEK(), '--eksik-dosya-kabul=1']);
      assert.equal(kuru.kod, 0, kuru.cikti);
      assert.match(kuru.cikti, /TUTARI YAZILMAMIŞ 1 ödeme satırı/);
      assert.match(kuru.cikti, /engeller:\n[^]*--tutarsiz-odeme=/);
      await reddet(sil(F, p), /--tutarsiz-odeme=<sakla\|sil>/);
      await reddet(kos('ofis-sil', [...kimlikli(F), `--paket=${p}`, ...YEDEK(), '--eksik-dosya-kabul=1', '--tutarsiz-odeme=evet', '--gercekten-sil']), /--tutarsiz-odeme=<sakla\|sil>/);
      assert.deepEqual([disOzet(F, giden), ofisOzeti(F)], once, 'seçim yapılmadan hiçbir şey değişmedi');

      const r = await kos('ofis-sil', [...kimlikli(F), `--paket=${p}`, ...YEDEK(), '--eksik-dosya-kabul=1', `--tutarsiz-odeme=${secim}`, '--gercekten-sil']);
      assert.equal(r.kod, 0, r.cikti);
      assert.deepEqual(disOzet(F, giden), once[0]);
      assert.deepEqual(dolular(ofisOzeti(F)), secim === 'sil' && !odemeler.length ? [] : ['org_billing_profiles', 'organizations', 'subscription_payment_events']);
      const tutanak = JSON.parse(readFileSync(`${p}.silme-tutanagi.json`, 'utf8'));
      assert.deepEqual(tutanak.tutarsiz_odeme, { satir: 1, secim });
      const satirlar = oku(`select to_jsonb(t) from public.subscription_payment_events t where organization_id = '${F.id}'`).map((x) => [x.kind, x.amount, x.currency]);
      if (secim === 'sil') {
        assert.deepEqual(satirlar, odemeler.map(() => ['payment_succeeded', 500, 'TRY']), 'yalnız tutarı yazılı ödeme kaldı');
        continue;
      }

      assert.deepEqual(satirlar, [['payment_succeeded', null, null]]);
      const liste = async () => (await kos('ofis-saklanan', [])).cikti;
      assert.match(await liste(), /5 yıl: .* · tutar yazılı değil/);
      // Durumu değiştirilen saklanan kayıt listeden sessizce düşmez
      psql(`update public.organizations set status = 'active' where id = '${F.id}'`);
      assert.match(await liste(), new RegExp(`! saklanan-${F.id.replaceAll('-', '').slice(0, 12)} · ${F.id} · durum: active`));
      const degisik = await kos('ofis-saklanan', [`--kisa-ad=saklanan-${F.id.replaceAll('-', '').slice(0, 12)}`, `--kimlik=${F.id}`, '--saklama-yili=5', '--gercekten-sil']);
      assert.equal(degisik.kod, 2, degisik.cikti);
      assert.match(degisik.cikti, /saklanan ödeme kaydı koşuluna uymuyor/);
    }
  });

  test('OTS-15 · teslim paketi düzeltmeyi, eski değeri ve yazanı ele vermez', async (t) => {
    if (!uzatmaSutunu()) return t.skip('extension_type (bekleyen) bu veritabanında uygulanmamış');
    const o = await odemeliOfis('s', []);
    const olay = (no) => `manual-ext-${o.id}-${no}`;
    psql(`insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, extension_type, amount, currency, paid_on, document_no, created_by) values
        ('${o.id}', 'manual', '${olay(1)}', 'succeeded', 'bank_transfer', 4321.09, 'TRY', '2025-01-01', 'ESKI-NO', '${o.u.sahip.id}'), ('${o.id}', 'manual', '${olay(2)}', 'succeeded', 'bank_transfer', 60, 'TRY', '2025-01-02', 'BELGE-IKI', '${o.u.sahip.id}');
      insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, created_by) values ('${o.id}', 'manual', '${olay(3)}', 'succeeded', '${o.u.sahip.id}');
      insert into public.subscription_extension_corrections (organization_id, event_id, seq, extension_type, amount, currency, paid_on, reason) select organization_id, id, 1, 'bank_transfer', 5000.5, 'TRY', '2025-02-01', 'NEDEN' from public.subscription_payment_events where provider_event_id = '${olay(1)}';
      insert into public.audit_logs (organization_id, actor_label, action) values ('${o.id}', 'Platform Kişisi', 'subscription.extension_type'), ('${o.id}', 'Platform Kişisi', 'subscription.extension_corrected'), ('${o.id}', null, 'subscription.extended');
      insert into public.audit_logs (organization_id, actor_id, actor_label, action) values ('${o.id}', '${o.u.danisman.id}', 'Platform Kişisi', 'subscription.plan_set'), ('${o.id}', '${o.u.danisman.id}', 'Ofis Kişisi', 'site.published');`);
    if (iadeTablosu()) iadeYaz(o.id, olay(1), [[[88.77, '2025-02-02', 'ESKI-NO'], [100.5, '2025-02-03', 'BELGE-IKI']], [[66.55, '2025-02-04'], null]], o.u.sahip.id);
    const p = await teslimEt(o, 'paket-duzeltme');
    const json = (ad) => JSON.parse(readFileSync(path.join(p, 'json', `${ad}.json`), 'utf8'));
    const satir = (no) => json('subscription_payment_events').find((x) => x.provider_event_id === olay(no));
    const alan = (x) => [x.extension_type, x.amount, x.currency, x.paid_on, x.document_no, x.created_by];
    assert.deepEqual([1, 2, 3].map((n) => alan(satir(n))), [
      ['bank_transfer', 5000.5, 'TRY', '2025-02-01', null, null],
      ['bank_transfer', 60, 'TRY', '2025-01-02', null, null],
      [null, null, null, null, null, null],
    ]);
    // Platform işleminin yapanı pakette de "KARAYS"tır (geçiş uygulanmasa bile); ofisin kendi işlemi değişmez
    const yapan = (action) => json('audit_logs').filter((x) => x.action === action).map((x) => [x.actor_id, x.actor_label]);
    assert.deepEqual([yapan('subscription.plan_set'), yapan('site.published').at(-1)], [[[null, 'KARAYS']], [o.u.danisman.id, 'Ofis Kişisi']]);
    // İadenin yalnız geçerli tutarı ve tarihi verilir
    if (iadeTablosu()) assert.deepEqual(json('subscription_extension_refunds'), [{ event_id: satir(1).id, amount: 100.5, currency: 'TRY', refunded_on: '2025-02-03' }]);
    const islemler = json('audit_logs').map((x) => x.action);
    assert.ok(islemler.includes('subscription.extended') && !islemler.some((x) => x.startsWith('subscription.extension_')));
    const kayit = JSON.parse(readFileSync(path.join(p, 'icerik.json'), 'utf8')).tablolar.find((x) => x.ad === 'audit_logs');
    assert.deepEqual([kayit.haric_satir, kayit.satir - islemler.length], [2, 2]);
    for (const f of dosyalari(p).filter((x) => /\.(csv|json)$/.test(x))) assert.doesNotMatch(readFileSync(f, 'utf8'), /4321[.,]09|88[.,]77|66[.,]55|ESKI-NO|BELGE-IKI|Platform Kişisi|NEDEN/, f);
    // Dışarıda bırakılan satırlar silmeyi durdurmaz
    const kuru = await kos('ofis-sil', [...kimlikli(o), `--paket=${p}`, ...YEDEK(), '--eksik-dosya-kabul=1', '--tutarsiz-odeme=sil']);
    assert.equal(kuru.kod, 0, kuru.cikti);
    assert.match(kuru.cikti, /Engel yok/);
  });

  test('OTS-17 · ofisin üyesi olmayan kişinin kimlik numarası pakete girmez; ofisin kişileri ve sayımlar aynen kalır', async () => {
    const o = await w.org('y', { sahip: 'owner', danisman: 'agent', ayrilan: 'agent' });
    o.slug = `ofistest-${w.run}-y`;
    await doldur(o, o.u.danisman.id, `ISARETY${w.run}`);
    const yonetici = await w.user('y-karays');
    const eskiYonetici = await w.user('y-eski-karays');
    psql(`update public.profiles set is_super_admin = true where id = '${yonetici.id}'`);
    ok(await service.from('organization_members').delete().eq('organization_id', o.id).eq('user_id', o.u.ayrilan.id));
    psql(`update public.pages set updated_by = '${o.u.ayrilan.id}' where organization_id = '${o.id}';
      insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, metadata) values
        ('${o.id}', '${o.u.sahip.id}', 'Ofis Sahibi', 'member.updated', 'user', '${o.u.danisman.id}', jsonb_build_object('kisi', '${o.u.danisman.id}')),
        ('${o.id}', '${o.u.sahip.id}', 'Ofis Sahibi', 'member.updated', 'user', '${yonetici.id}', jsonb_build_object('kisi', '${yonetici.id}', 'liste', jsonb_build_array('${eskiYonetici.id}', '${o.u.ayrilan.id}')));
      update public.customers set notes = 'kayit "${yonetici.id}' where organization_id = '${o.id}';
      update public.organizations set status = 'cancelled' where id = '${o.id}';`);
    // Hesabı gösteren BÜTÜN sütunlar şemadan bulunur: elle tutulan liste yeni sütunu kaçırırdı
    const sutunlar = psql(`select c.relname || ' ' || a.attname from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
      where k.contype = 'f' and c.relnamespace = 'public'::regnamespace and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
        and exists (select 1 from pg_attribute s where s.attrelid = c.oid and s.attname = 'organization_id') and (c.relname, a.attname) <> ('organization_members', 'user_id') order by 1`).split('\n').map((x) => x.split(' '));
    assert.ok(sutunlar.length > 40, `${sutunlar.length} sütun`);

    const kontrol = async (isim, yabancilar) => {
      const once = ofisOzeti(o);
      const p = await teslimEt(o, isim);
      assert.deepEqual(ofisOzeti(o), once, 'teslim yalnız okur');
      for (const f of dosyalari(p).filter((x) => /\.(csv|json|txt)$/.test(x))) for (const y of yabancilar) assert.ok(!readFileSync(f, 'utf8').includes(y), `${path.relative(p, f)}: ofis dışından kişinin numarası`);
      const icerik = JSON.parse(readFileSync(path.join(p, 'icerik.json'), 'utf8'));
      const bosalan = [];
      for (const t of icerik.tablolar.filter((x) => x.teslim)) {
        const pakette = JSON.parse(readFileSync(path.join(p, 'json', `${t.ad}.json`), 'utf8'));
        assert.equal(t.satir, Number(once[t.ad].split('|')[0]), t.ad);
        assert.equal(pakette.length, t.satir - (t.haric_satir ?? 0), t.ad);
        // Boşalan alan dışında satır veritabanındakiyle birebir; sütunlar eksilmez
        const vt = new Map(oku(`select to_jsonb(x) from public."${t.ad}" x where ${t.ad === 'organizations' ? 'id' : 'organization_id'} = '${o.id}'`).map((x) => [JSON.stringify([x.id, x.key, x.feature_id, x.property_id]), x]));
        for (const satir of pakette) {
          const asil = vt.get(JSON.stringify([satir.id, satir.key, satir.feature_id, satir.property_id]));
          if (!asil) continue;
          for (const [k, v] of Object.entries(satir)) {
            const uyeninki = asil[k];
            if (yabancilar.includes(uyeninki)) {
              assert.equal(v, null, `${t.ad}.${k}`);
              bosalan.push(`${t.ad}.${k}`);
            } else if (sutunlar.some(([a, b]) => a === t.ad && b === k) && t.ad !== 'audit_logs' && t.ad !== 'subscription_payment_events') assert.equal(v, uyeninki, `${t.ad}.${k}: ofisin kendi kişisi aynen`);
          }
        }
        const [baslik] = readFileSync(path.join(p, 'tablolar', `${t.ad}.csv`), 'utf8').replace(/^\ufeff/, '').split('\r\n');
        if (pakette.length) assert.deepEqual(baslik.split(';').sort(), Object.keys(pakette[0]).sort(), `${t.ad}: sütunlar`);
      }
      return { p, bosalan, json: (ad) => JSON.parse(readFileSync(path.join(p, 'json', `${ad}.json`), 'utf8')) };
    };

    const ilk = await kontrol('paket-yabanci-1', [yonetici.id, eskiYonetici.id]);
    assert.equal(ilk.json('pages').find((x) => x.key === 'about').updated_by, o.u.ayrilan.id, 'ayrılmış üye ofisin kendi kişisidir');
    assert.equal(ilk.json('customers')[0].created_by, o.u.danisman.id);
    assert.deepEqual([...new Set(ilk.json('customers').map((x) => x.notes))], ['kayit "KARAYS'], 'metnin sonundaki numara paketi bozmaz');
    const islem = ilk.json('audit_logs').filter((x) => x.action === 'member.updated' && x.metadata?.kisi !== undefined);
    assert.deepEqual(islem.map((x) => [x.target_id, x.metadata]), [
      [o.u.danisman.id, { kisi: o.u.danisman.id }],
      [null, { kisi: null, liste: [null, o.u.ayrilan.id] }],
    ]);

    // Her "kim yaptı" sütununa ofis dışından biri yazılır: şu anki ve eski KARAYS yöneticisi sırayla (davetin hesabı
    // silmeye adaydır, oraya silinmeyen şu anki yönetici yazılır)
    const kim = (t, i) => (i % 2 || /invit/.test(t) ? yonetici.id : eskiYonetici.id);
    psql(`begin; set local session_replication_role = replica;
      ${sutunlar.map(([t, s], i) => `update public."${t}" set "${s}" = '${kim(t, i)}' where organization_id = '${o.id}';`).join('\n')}
      update public.notifications set dedupe_key = 'ofis-testi:${yonetici.id}:' || id where organization_id = '${o.id}'; commit;`);
    const son = await kontrol('paket-yabanci-2', [yonetici.id, eskiYonetici.id]);
    for (const ad of ['organization_member_invites.invited_by', 'organization_design_families.granted_by', 'organization_settings.updated_by', 'organization_members.created_by', 'pages.updated_by', 'media_assets.created_by', 'favorites.user_id', 'notifications.user_id'])
      assert.ok(son.bosalan.includes(ad), `${ad} boşalmalı`);
    assert.equal(son.json('organization_members').length, 2);

    // Boşalan alanlar silmenin sayım ve özet denetimini bozmaz
    const giden = [o.u.sahip.id, o.u.danisman.id];
    const dis = disOzet(o, giden);
    const r = await sil(o, son.p);
    assert.equal(r.kod, 0, r.cikti);
    assert.deepEqual(dolular(ofisOzeti(o)), []);
    assert.deepEqual(disOzet(o, giden), dis, 'öteki ofisler değişmedi');
    assert.equal(psql(`select count(*) from auth.users where id in ('${[yonetici.id, eskiYonetici.id].join("', '")}')`), '2', 'ofis dışındaki hesaplar durur');
  });

  test('OTS-14 · ücretsiz uzatma ödeme sayılmaz, havale en az ödeme bilgisiyle kalır; türü seçilmemiş eski satır yine sorulur', async (t) => {
    if (!uzatmaSutunu()) return t.skip('extension_type (bekleyen) bu veritabanında uygulanmamış');
    const havale = (tutar, gun, no = null) => ['bank_transfer', tutar, gun, no];
    const F = ['free', null, null, null];
    // Her uzatma: [özgün kayıt, ...düzeltmeler]; null: türü seçilmemiş eski uzatma. kalan: [ödeme satırı, düzeltme]
    const durumlar = [
      { harf: 'j', uzatmalar: [[F]], kalan: [0, 0] },
      { harf: 'k', uzatmalar: [null, [F], [havale(1250.5, '2025-12-30', 'DK-1/2')]], secim: 'sil', kalan: [1, 0], yillar: [2025] },
      { harf: 'm', uzatmalar: [null, [F], [havale(1250.5, '2025-12-30')]], secim: 'sakla', kalan: [2, 0] },
      { harf: 'n', uzatmalar: [[F, havale(900, '2024-01-01', 'FT.7')]], kalan: [1, 1], yillar: [2024] },
      { harf: 'p', uzatmalar: [[havale(900, '2025-01-01'), F]], kalan: [0, 0] },
      { harf: 'r', uzatmalar: [[havale(900, '2025-01-01'), F, havale(950.25, '2020-06-01', 'A-1')]], kalan: [1, 2], yillar: [2020] },
      // İade kendi tarihinden sayılır: süresi 2025 sonunda dolan 2020 ödemesi, son geçerli iadesi 2024'te olduğu için onunla birlikte durur
      ...(iadeTablosu()
        ? [
            { harf: 'v', uzatmalar: [[havale(900, '2020-05-01')]], iadeler: [[[100, '2021-03-01', 'I-1'], [120.5, '2024-03-01', 'I-2']], [[50, '2025-01-01'], null]], kalan: [1, 0, 4], yillar: [2024], iadeSatiri: /iade: 120,50 TL, 2024-03-01/ },
            { harf: 'z', uzatmalar: [[havale(900, '2020-02-01')]], iadeler: [[[100, '2020-03-01']]], kalan: [1, 0, 1], yillar: [2020], iadeSatiri: /iade: 100,00 TL, 2020-03-01/ },
          ]
        : []),
    ];
    const deger = (x) => x.map((v) => (v === null ? 'null' : `'${v}'`)).join(', ');
    for (const { harf, uzatmalar, iadeler = [], secim, kalan, yillar, iadeSatiri } of durumlar) {
      const o = await odemeliOfis(harf, []);
      for (const [i, zincir] of uzatmalar.entries()) {
        const olay = `manual-ext-${randomUUID()}`;
        ok(await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: olay, p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: o.id, p_period_end: new Date(Date.now() + (40 + i) * 864e5).toISOString() }));
        if (!zincir) continue;
        const para = (x) => (x[0] === 'free' ? 'null' : "'TRY'");
        psql(`update public.subscription_payment_events set (extension_type, amount, paid_on, document_no, currency) = (select v.t, v.a::numeric, v.p::date, v.n, v.c::public.currency_code from (values (${deger(zincir[0])}, ${para(zincir[0])})) v (t, a, p, n, c)) where provider_event_id = '${olay}'`);
        for (const [s, d] of zincir.slice(1).entries())
          psql(`insert into public.subscription_extension_corrections (organization_id, event_id, seq, extension_type, amount, paid_on, document_no, currency, reason, created_by)
            select organization_id, id, ${s + 1}, v.t, v.a::numeric, v.p::date, v.n, v.c::public.currency_code, 'NEDEN ${o.isaret}', '${o.u.sahip.id}' from public.subscription_payment_events, (values (${deger(d)}, ${para(d)})) v (t, a, p, n, c) where provider_event_id = '${olay}'`);
        iadeYaz(o.id, olay, iadeler, o.u.sahip.id);
      }
      const tablo = (ad) => oku(`select to_jsonb(t) from public.${ad} t where organization_id = '${o.id}' order by ${ad.endsWith('corrections') ? 'event_id, seq' : 'id'}`);
      const satirOnce = tablo('subscription_payment_events');
      const zincirOnce = tablo('subscription_extension_corrections');
      const iadeOnce = iadeTablosu() ? tablo('subscription_extension_refunds') : [];
      const p = await teslimEt(o, `paket-tur-${harf}`);
      const giden = [o.u.sahip.id, o.u.danisman.id];
      const once = disOzet(o, giden);
      const komut = (...ek) => kos('ofis-sil', [...kimlikli(o), `--paket=${p}`, ...YEDEK(), '--eksik-dosya-kabul=1', ...ek]);
      const kuru = await komut();
      assert.equal(kuru.kod, 0, kuru.cikti);
      const say = (tur) => uzatmalar.filter((z) => z && z.at(-1)[0] === tur).length;
      assert.match(kuru.cikti, new RegExp(`Elle dönem uzatma: ${say('free')} ücretsiz .*, ${say('bank_transfer')} havaleyle ödendi`));
      if (secim) {
        assert.match(kuru.cikti, /TUTARI YAZILMAMIŞ 1 ödeme satırı/, 'yalnız türü seçilmemiş satır sorulur');
        await reddet(komut('--gercekten-sil'), /--tutarsiz-odeme=<sakla\|sil>/);
      } else {
        assert.doesNotMatch(kuru.cikti, /TUTARI YAZILMAMIŞ/);
        assert.match(kuru.cikti, /Engel yok/);
      }
      const r = await komut(...(secim ? [`--tutarsiz-odeme=${secim}`] : []), '--gercekten-sil');
      assert.equal(r.kod, 0, r.cikti);
      assert.deepEqual(disOzet(o, giden), once, 'öteki ofisler değişmedi');

      const satirlar = tablo('subscription_payment_events');
      const zincirler = tablo('subscription_extension_corrections');
      const iadeSon = iadeTablosu() ? tablo('subscription_extension_refunds') : [];
      assert.deepEqual([satirlar.length, zincirler.length, iadeSon.length], [...kalan, 0].slice(0, 3), `${harf}: kalan satır, düzeltme ve iade`);
      assert.deepEqual(iadeSon, iadeOnce.map((x) => ({ ...x, reason: null, created_by: null })), 'iade zinciri kişi ve neden dışında birebir');
      // Kalan satır ve düzeltme, boşaltılan alanlar dışında öncekiyle birebir
      assert.deepEqual(satirlar, satirOnce.filter((x) => satirlar.some((y) => y.id === x.id)).map((x) => ({ ...x, provider_event_id: `saklanan-${x.id}`, subscription_id: null, created_by: null, payload_sha256: null })));
      assert.deepEqual(zincirler, zincirOnce.filter((x) => zincirler.some((y) => y.id === x.id)).map((x) => ({ ...x, reason: null, created_by: null })));
      // Fatura bilgisi ancak kalan ödeme varsa durur; ücretsiz uzatma tek başına hiçbir şey bırakmaz
      assert.deepEqual(dolular(ofisOzeti(o)), kalan[0] ? ['org_billing_profiles', 'organizations', ...(kalan[1] ? ['subscription_extension_corrections'] : []), ...(kalan[2] ? ['subscription_extension_refunds'] : []), 'subscription_payment_events'] : []);
      if (!yillar) continue;
      const liste = (await kos('ofis-saklanan', [`--kisa-ad=saklanan-${o.id.replaceAll('-', '').slice(0, 12)}`, `--kimlik=${o.id}`, '--saklama-yili=5'])).cikti;
      for (const y of yillar) assert.match(liste, new RegExp(`${y} yılının kaydı · 5 yıl: ${y + 5}-12-31.* · havaleyle ödendi: [\\d.]+,\\d+ TL, ${uzatmalar.at(-1).at(-1)[2].slice(0, 4)}-`), liste);
      if (iadeSatiri) assert.match(liste, iadeSatiri);
      // Saklanan kayıt da elle silinemez; süresi dolunca yalnız betik siler
      assert.throws(() => psql(`delete from public.organizations where id = '${o.id}'`), /record_immutable/);
      if (harf === 'v') assert.match(liste, /5 yıllık süresi dolan satır yok/);
      if (harf === 'r' || harf === 'z') {
        const son = await kos('ofis-saklanan', [`--kisa-ad=saklanan-${o.id.replaceAll('-', '').slice(0, 12)}`, `--kimlik=${o.id}`, '--saklama-yili=5', '--gercekten-sil']);
        assert.equal(son.kod, 0, son.cikti);
        assert.deepEqual(dolular(ofisOzeti(o)), []);
      }
    }
  });
});
