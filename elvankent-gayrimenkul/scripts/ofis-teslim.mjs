#!/usr/bin/env node
/**
 * Tek ofisin bütün verisini bir klasöre çıkarır (yalnız okur). Kılavuz: docs/operations/ofis-teslim-silme.md
 *
 *   npm run ofis:teslim -- --kisa-ad=<kısa ad> --kimlik=<ofis kimliği> --cikti=<yeni klasör>
 *
 * Paket: okunur/ (Türkçe başlıklı CSV), tablolar/ (her tablo CSV), json/ (aynı kayıtlar eksiksiz), fotograflar/, marka/, dosyalar/,
 * icerik.json (sayımlar, SHA-256 özetleri, dışarıda bırakılanlar) ve onun özeti. Kayıtlar tek anlık görüntüden okunur.
 * Yerel olmayan hedefte ayrıca --canli-onay=<ana makine> gerekir.
 *
 * Ortam: DB_URL (doğrudan bağlantı), NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. `psql` kurulu olmalı.
 */
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import * as crm from '../src/modules/crm/constants.ts';
import { csvCell, toCsv } from '../src/modules/export/csv.ts';
import { TASK_REPEAT_LABELS } from '../src/modules/crm/tasks-schema.ts';
import * as ilan from '../src/modules/properties/constants.ts';
import { ROLE_LABELS } from '../src/platform/auth/permissions.ts';
import { ad, ayniKurulum, bayraklar, calistir, dosyaOzeti, dosyaSql, Dur, gizlilikNotu, hedefReddi, kapsamiDogrula, katalogOku, kimlikBosalt, metin, OKUMA_BASI, ofisKosulu, ofisOku, ozet, ozetSql, PAKET_BICIMI, sorguSatirlari, teslimKarari, teslimSatirKurali, yabanciHesapSql } from './ofis-ortak.mjs';

/** Uygulamanın "@/…" adları (tsconfig paths) */
registerHooks({ resolve: (ad, baglam, sonraki) => sonraki(ad.startsWith('@/') ? new URL(`../src/${ad.slice(2)}.ts`, import.meta.url).href : ad, baglam) });
const { listingEmbed } = await import('../src/modules/properties/embeds.ts');

const GOREV = { open: 'Açık', done: 'Tamamlandı', cancelled: 'İptal' };
/** Okunur dosyalarda adla birleştirilen tablolar bellekte tutulur; geri kalanı satır satır diske yazılır */
const BELLEKTE = new Set(['properties', 'property_locations', 'property_features', 'property_parcels', 'media_assets', 'customers', 'leads', 'lead_activities', 'pipeline_stages', 'tasks', 'appointments', 'collections', 'collection_items', 'organization_settings']);
const ADLAR = { cities: 'name', districts: 'name', neighborhoods: 'name', property_types: 'name', features: 'label' };
const UZANTI = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif' };

/** Excel'in Türkçe kurulumunda ondalık ayırıcı virgüldür; noktalı sayı binlik sanılabilir. Eksiksiz değer json/ klasöründedir. */
const hucre = (v) => (typeof v === 'number' && !Number.isInteger(v) ? String(v).replace('.', ',') : v);
const zamanBicimi = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const zaman = (v) => (v ? zamanBicimi.format(new Date(v)) : null);
const evet = (v) => (v === null || v === undefined ? null : v ? 'Evet' : 'Hayır');
const etiket = (harita, v) => (Array.isArray(v) ? v.map((x) => harita[x] ?? x).join(', ') : v == null ? null : (harita[v] ?? v));
const guvenliAd = (x) => String(x).normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'adsiz';

function ciktiReddi(cikti) {
  const depo = fileURLToPath(new URL('../../', import.meta.url));
  if ((cikti + path.sep).startsWith(depo)) return 'çıktı klasörü depo içinde olamaz (paket kişisel veri taşır, depo herkese açıktır)';
  for (let d = path.dirname(cikti); ; d = path.dirname(d)) {
    if (existsSync(path.join(d, '.git'))) return 'çıktı klasörü bir git deposunun içinde olamaz (paket kişisel veri taşır)';
    if (d === path.dirname(d)) break;
  }
  if (existsSync(cikti)) return 'çıktı klasörü zaten var; yeni bir ad verin';
  return null;
}

/** Kayıtları tek anlık görüntüden okur; tabloları okurken diske yazar */
async function kayitlariYaz(kok, kapsam, kimlik) {
  const kararlar = new Map(kapsam.kapsam.map((t) => [t.ad, teslimKarari(t)]));
  const sql = [OKUMA_BASI, '\\echo ##yabanci', `${yabanciHesapSql(kapsam, kimlik)};`];
  const yabanci = new Set();
  for (const t of kapsam.kapsam) {
    const kosul = ofisKosulu(kapsam, t.ad, 't', kimlik);
    const kural = teslimSatirKurali(kapsam, t.ad);
    sql.push(`\\echo ##ozet ${t.ad}`, `select json_build_object('n', n, 'h', h, 'disarida', ${kural.disarida ? `(select count(*) from public.${ad(t.ad)} t where ${kosul} and ${kural.disarida})` : '0'})::text from (select ${ozetSql(`public.${ad(t.ad)}`, kosul)}) x;`);
    const k = kararlar.get(t.ad);
    if (!k.dahil) continue;
    const sira = t.pk.length ? ` order by ${t.pk.map((c) => `t.${ad(c)}`).join(', ')}` : '';
    sql.push(`\\echo ##tablo ${t.ad}`, `select to_jsonb(x)::text from (select ${k.sutunlar.map((c) => (kural.deger[c] ? `${kural.deger[c]} as ${ad(c)}` : `t.${ad(c)}`)).join(', ')} from public.${ad(t.ad)} t where ${kosul}${kural.disarida ? ` and not (${kural.disarida})` : ''}${sira}) x;`);
  }
  for (const [tablo, sutun] of Object.entries(ADLAR)) if (kapsam.genel.includes(tablo)) sql.push(`\\echo ##ad ${tablo}`, `select json_build_object('id', id, 'ad', ${ad(sutun)})::text from public.${ad(tablo)};`);
  sql.push(
    '\\echo ##uyeler',
    `select json_build_object('id', m.user_id, 'ad', p.full_name, 'eposta', u.email, 'rol', m.role, 'durum', m.status, 'eklenme', m.created_at)::text
       from public.organization_members m left join public.profiles p on p.id = m.user_id left join auth.users u on u.id = m.user_id where m.organization_id = ${metin(kimlik)} order by m.created_at, m.user_id;`,
    '\\echo ##dosyalar',
    `${dosyaSql(kapsam, kimlik)};`,
    'rollback;\n',
  );

  const veri = { satirlar: {}, ozetler: new Map(), adlar: {}, uyeler: [], dosyalar: [], yazilan: new Map() };
  for (const t of Object.keys(ADLAR)) veri.adlar[t] = new Map();
  let bolum = null, tablo = null, acik = null;
  const kapat = () => {
    if (!acik) return;
    writeSync(acik.json, acik.n ? '\n]\n' : ']\n');
    closeSync(acik.json);
    closeSync(acik.csv);
    veri.yazilan.set(acik.tablo, acik.n);
    acik = null;
  };
  try {
    for await (const ham of sorguSatirlari(sql.join('\n'))) {
      if (ham.startsWith('##')) {
        kapat();
        [bolum, tablo] = ham.slice(2).split(' ');
        if (bolum === 'tablo') {
          acik = { tablo, n: 0, sutunlar: kararlar.get(tablo).sutunlar, json: openSync(path.join(kok, 'json', `${tablo}.json`), 'wx', 0o600), csv: openSync(path.join(kok, 'tablolar', `${tablo}.csv`), 'wx', 0o600) };
          writeSync(acik.json, '[');
          writeSync(acik.csv, toCsv(acik.sutunlar.map((c) => ({ key: c, label: c })), []));
          if (BELLEKTE.has(tablo)) veri.satirlar[tablo] = [];
        }
        continue;
      }
      if (bolum === 'yabanci') {
        yabanci.add(ham);
        continue;
      }
      const satir = bolum === 'tablo' ? kimlikBosalt(ham, yabanci) : ham;
      const v = JSON.parse(satir);
      if (bolum === 'tablo') {
        writeSync(acik.json, `${acik.n++ ? ',' : ''}\n${satir}`); // veritabanının yazdığı metin: büyük sayılar yuvarlanmaz
        writeSync(acik.csv, `${acik.sutunlar.map((c) => csvCell(hucre(v[c]))).join(';')}\r\n`);
        veri.satirlar[tablo]?.push(v);
      } else if (bolum === 'ozet') veri.ozetler.set(tablo, v);
      else if (bolum === 'ad') veri.adlar[tablo].set(v.id, v.ad);
      else if (bolum === 'uyeler') veri.uyeler.push(v);
      else if (bolum === 'dosyalar') veri.dosyalar.push(v);
    }
  } finally {
    kapat();
  }
  for (const [t, k] of kararlar) if (k.dahil && veri.yazilan.get(t) !== veri.ozetler.get(t).n - veri.ozetler.get(t).disarida) throw new Error(`${t}: yazılan satır sayısı veritabanındaki sayıyla uyuşmuyor`);
  return { ...veri, kararlar };
}

/** Depodaki dosyanın paketteki yeri: özgün fotoğraflar ilan numarasıyla, marka görselleri marka/ altında, geri kalanı depodaki yoluyla */
function paketYerleri(veri) {
  const ilanlar = new Map((veri.satirlar.properties ?? []).map((p) => [p.id, p]));
  const medya = new Map((veri.satirlar.media_assets ?? []).filter((m) => m.original_path).map((m) => [m.original_path, m]));
  const dolu = new Set();
  return veri.dosyalar.map((d) => {
    const parcalar = d.yol.split('/');
    if (parcalar.some((p) => !p || p === '.' || p === '..' || /[\\\0]/.test(p))) throw new Dur(`depoda güvenli olmayan dosya yolu: ${d.kova}`);
    const m = d.kova === 'media-originals' ? medya.get(d.yol) : null;
    let yer = ['dosyalar', d.kova, ...parcalar].join('/');
    if (m) {
      const klasor = m.property_id ? `ilan-${guvenliAd(ilanlar.get(m.property_id)?.reference_no ?? m.property_id)}` : 'genel';
      yer = `fotograflar/${klasor}/${String((m.sort_order ?? 0) + 1).padStart(2, '0')}-${m.id.slice(0, 8)}.${UZANTI[m.mime_type] ?? 'bin'}`;
    } else if (d.kova === 'branding') yer = `marka/${parcalar.at(-1)}`;
    if (dolu.has(yer.toLowerCase())) yer = ['dosyalar', d.kova, ...parcalar].join('/');
    dolu.add(yer.toLowerCase());
    return { ...d, paket_yolu: yer };
  });
}

async function dosyalariIndir(kok, db, dosyalar) {
  const sira = [...dosyalar];
  const isci = async () => {
    for (let d; (d = sira.shift()); ) {
      let hata;
      for (let deneme = 0; deneme < 3; deneme++) {
        const { data, error } = await db.storage.from(d.kova).download(d.yol);
        if (error) { hata = error.message; continue; }
        const buf = Buffer.from(await data.arrayBuffer());
        if (d.boyut !== null && buf.length !== d.boyut) { hata = 'boyut uyuşmuyor'; continue; }
        const hedef = path.join(kok, d.paket_yolu);
        mkdirSync(path.dirname(hedef), { recursive: true, mode: 0o700 });
        writeFileSync(hedef, buf, { flag: 'wx', mode: 0o600 });
        Object.assign(d, { boyut: buf.length, sha256: ozet(buf) });
        hata = null;
        break;
      }
      if (hata) throw new Error(`dosya indirilemedi (${d.kova}): ${hata}`);
    }
  };
  await Promise.all([isci(), isci(), isci(), isci()]);
}

/** Kaydı olup depoda dosyası olmayan görseller (paket eksiksiz sanılmasın); uygulamayla gelen ortak örnek görseller ayrı sayılır */
function eksikDosyalar(veri) {
  const var_ = new Set(veri.dosyalar.map((d) => d.yol));
  const eksik = [];
  const uygulama = [];
  for (const m of veri.satirlar.media_assets ?? []) {
    if (m.status && m.status !== 'ready') continue;
    if (m.original_path && !var_.has(m.original_path)) eksik.push({ kayit: `media_assets/${m.id}`, neden: 'özgün dosya depoda yok' });
    else if (!m.original_path) {
      const yol = m.public_base ?? m.legacy_path;
      if (yol?.startsWith('/')) uygulama.push({ kayit: `media_assets/${m.id}`, yol });
      else if (!yol || (m.public_base ? !veri.dosyalar.some((d) => d.yol.startsWith(`${yol}/`)) : !var_.has(yol))) eksik.push({ kayit: `media_assets/${m.id}`, neden: 'görselin dosyası depoda yok' });
    }
  }
  for (const s of veri.satirlar.organization_settings ?? [])
    for (const [k, v] of Object.entries(s)) if (k.endsWith('_url') && typeof v === 'string' && v.startsWith('organizations/') && !var_.has(v)) eksik.push({ kayit: `organization_settings/${k}`, neden: 'marka dosyası depoda yok' });
  return { eksik, uygulama };
}

function okunurYaz(kok, veri, dosyalar) {
  const s = (t) => veri.satirlar[t] ?? [];
  const harita = (t, anahtar = 'id') => new Map(s(t).map((r) => [r[anahtar], r]));
  const [ilanlar, musteriler, talepler, asamalar, konumlar, parseller, sunumlar] = [harita('properties'), harita('customers'), harita('leads'), harita('pipeline_stages'), harita('property_locations', 'property_id'), harita('property_parcels', 'property_id'), harita('collections')];
  const uyeler = new Map(veri.uyeler.map((u) => [u.id, u.ad || u.eposta]));
  const kisi = (id) => (id ? (uyeler.get(id) ?? 'eski üye') : null);
  const yer = (t, id) => veri.adlar[t].get(id) ?? null;
  const ilanAdi = (id) => (id ? [ilanlar.get(id)?.reference_no, ilanlar.get(id)?.title].filter(Boolean).join(' · ') : null);
  const donanim = new Map();
  for (const f of s('property_features')) donanim.set(f.property_id, [...(donanim.get(f.property_id) ?? []), yer('features', f.feature_id)].filter(Boolean));
  const paketteki = new Map(dosyalar.map((d) => [d.yol, d.paket_yolu]));
  const fotograf = s('media_assets').filter((m) => m.property_id);
  /** Birden çok kayıt türü [başlık, değer] çiftleriyle yazılır; sütun sırası ilk çiftlerin sırasıdır */
  const yaz = (dosya, basliklar, satirlar) => {
    const kolon = basliklar.map((b, i) => ({ key: String(i), label: b }));
    writeFileSync(path.join(kok, 'okunur', `${dosya}.csv`), toCsv(kolon, satirlar.map((r) => Object.fromEntries(r.map((v, i) => [String(i), hucre(v)])))), { flag: 'wx', mode: 0o600 });
  };

  // Para birimi sütunu olmayan veritabanında aidat ve depozito ₺'dir; tutar boşsa hücre de boştur
  const paraBirimi = (tutar, birim) => (tutar === null || tutar === undefined ? null : (birim ?? 'TRY'));
  yaz(
    'ilanlar',
    ['İlan no', 'Başlık', 'Açıklama', 'Durum', 'Çöp kutusunda', 'İlan türü', 'Kategori', 'Emlak tipi', 'Fiyat', 'Para birimi', 'Aidat', 'Aidat para birimi', 'Depozito', 'Depozito para birimi', 'İl', 'İlçe', 'Mahalle', 'Açık adres', 'Enlem', 'Boylam', 'Ada', 'Parsel', 'Brüt m²', 'Net m²', 'Oda', 'Bina yaşı', 'Kat', 'Toplam kat', 'Banyo', 'Isıtma', 'Otopark', 'Tapu durumu', 'Kullanım durumu', 'Asansör', 'Eşyalı', 'Krediye uygun', 'Site adı', 'Cephe', 'Manzara', 'Donanım', ...ilan.LISTING_EXTRA_EXPORT.map((c) => c.label), 'Fotoğraf sayısı', 'Video', 'Sanal tur', 'Site adresi', 'Yayın tarihi', 'Oluşturulma', 'Güncellenme'],
    s('properties').map((p) => {
      const k = konumlar.get(p.id) ?? {};
      const a = parseller.get(p.id) ?? p;
      return [p.reference_no, p.title, p.description, etiket(ilan.STATUS_LABELS, p.status), evet(Boolean(p.deleted_at)), etiket(ilan.LISTING_TYPE_LABELS, p.listing_type), etiket(ilan.CATEGORY_LABELS, p.category), yer('property_types', p.property_type_id), p.price, p.currency, p.dues, paraBirimi(p.dues, p.dues_currency), p.deposit, paraBirimi(p.deposit, p.deposit_currency), yer('cities', p.city_id), yer('districts', p.district_id), yer('neighborhoods', p.neighborhood_id), k.address, k.latitude, k.longitude, a.block_no, a.parcel_no, p.gross_m2, p.net_m2, p.rooms_label, p.building_age, etiket(ilan.FLOOR_LABELS, p.floor), p.total_floors, p.bathroom_count, etiket(ilan.HEATING_LABELS, p.heating), etiket(ilan.PARKING_LABELS, p.parking), etiket(ilan.DEED_STATUS_LABELS, p.deed_status), etiket(ilan.USAGE_STATUS_LABELS, p.usage_status), evet(p.has_elevator), evet(p.is_furnished), evet(p.credit_eligible), p.complex_name, etiket(ilan.FACADE_LABELS, p.facades), etiket(ilan.VIEW_LABELS, p.views), (donanim.get(p.id) ?? []).join(', '), ...ilan.LISTING_EXTRA_EXPORT.map((c) => ilan.listingExtraCell(c, p[c.key])), fotograf.filter((m) => m.property_id === p.id).length, listingEmbed('video', p.video_ref)?.page, listingEmbed('tour', p.tour_ref)?.page, `/ilan/${p.slug}`, zaman(p.published_at), zaman(p.created_at), zaman(p.updated_at)];
    }),
  );
  yaz(
    'fotograflar',
    ['İlan', 'Sıra', 'Kapak', 'Açıklama', 'Özgün dosya adı', 'Paketteki dosya'],
    fotograf.map((m) => [ilanAdi(m.property_id), (m.sort_order ?? 0) + 1, evet(m.is_cover), m.alt_text, m.original_filename, paketteki.get(m.original_path) ?? paketteki.get(m.legacy_path) ?? 'dosya yok']),
  );
  yaz(
    'musteriler',
    ['Ad soyad', 'Telefon', 'E-posta', 'Kaynak', 'Danışman', 'Aşama', 'Müşteri türü', 'Tercih edilen iletişim', 'Bölge', 'Notlar', 'Aydınlatma metnini okudu', 'Pazarlama izni', 'Arşivde', 'Silinmiş', 'Kayıt tarihi'],
    s('customers').map((c) => [c.full_name, c.phone, c.email, etiket(crm.LEAD_SOURCE_LABELS, c.source), kisi(c.assigned_to), etiket(crm.LIFECYCLE_LABELS, c.lifecycle_stage), etiket(crm.CUSTOMER_TYPE_LABELS, c.customer_type), etiket(crm.PREFERRED_CONTACT_LABELS, c.preferred_contact), c.area, c.notes, zaman(c.kvkk_consent_at), zaman(c.marketing_consent_at), evet(Boolean(c.archived_at)), evet(Boolean(c.deleted_at)), zaman(c.created_at)]),
  );
  yaz(
    'talepler',
    ['Tarih', 'Müşteri', 'Telefon', 'E-posta', 'Durum', 'Aşama', 'Kaynak', 'Talep türü', 'İlan', 'Mesaj', 'Bütçe (en az)', 'Bütçe (en fazla)', 'Para birimi', 'İstenen bölge', 'Danışman', 'Sonraki takip', 'Kapanış', 'Kayıp nedeni', 'Kayıp notu', 'Silinmiş'],
    s('leads').map((l) => {
      const c = musteriler.get(l.customer_id) ?? {};
      return [zaman(l.created_at), c.full_name, c.phone, c.email, etiket(crm.LEAD_STATUS_LABELS, l.status), asamalar.get(l.stage_id)?.name, etiket(crm.LEAD_SOURCE_LABELS, l.source), etiket(crm.LEAD_INTENT_LABELS, l.intent), ilanAdi(l.property_id), l.message, l.budget_min, l.budget_max, l.currency, l.desired_location, kisi(l.assigned_to), zaman(l.next_follow_up_at), zaman(l.closed_at), etiket(crm.LOST_REASON_LABELS, l.lost_reason), l.lost_note, evet(Boolean(l.deleted_at))];
    }),
  );
  yaz(
    'gorusmeler',
    ['Tarih', 'Müşteri', 'Tür', 'Not', 'Yazan'],
    s('lead_activities').map((a) => [zaman(a.created_at), musteriler.get(talepler.get(a.lead_id)?.customer_id)?.full_name, etiket(crm.ACTIVITY_KIND_LABELS, a.kind), a.body, kisi(a.created_by)]),
  );
  yaz(
    'gorevler',
    ['Görev', 'Not', 'Son tarih', 'Tekrar', 'Tekrar bitişi', 'Öncelik', 'Durum', 'Sorumlu', 'Müşteri', 'İlan', 'Tamamlanma', 'Oluşturulma'],
    s('tasks').map((g) => [g.title, g.notes, zaman(g.due_at), etiket(TASK_REPEAT_LABELS, g.repeat_rule), g.repeat_until?.split('-').reverse().join('.'), etiket(crm.PRIORITY_LABELS, g.priority), etiket(GOREV, g.status), kisi(g.assigned_to), musteriler.get(g.customer_id)?.full_name, ilanAdi(g.property_id), zaman(g.completed_at), zaman(g.created_at)]),
  );
  yaz(
    'randevular',
    ['Tarih', 'Süre (dk)', 'Durum', 'Müşteri', 'Telefon', 'İlan', 'Sorumlu', 'Not'],
    s('appointments').map((r) => [zaman(r.scheduled_at), r.duration_minutes, etiket(crm.APPOINTMENT_STATUS_LABELS, r.status), musteriler.get(r.customer_id)?.full_name, musteriler.get(r.customer_id)?.phone, ilanAdi(r.property_id), kisi(r.assigned_to), r.note]),
  );
  yaz(
    'sunumlar',
    ['Sunum', 'Müşteri', 'Mesaj', 'İlan', 'İlan notu', 'Oluşturulma'],
    s('collection_items').map((i) => {
      const c = sunumlar.get(i.collection_id) ?? {};
      return [c.title, musteriler.get(c.customer_id)?.full_name, c.message, ilanAdi(i.property_id), i.note, zaman(c.created_at)];
    }),
  );
  yaz('uyeler', ['Ad soyad', 'E-posta', 'Rol', 'Durum', 'Eklenme'], veri.uyeler.map((u) => [u.ad, u.eposta, etiket(ROLE_LABELS, u.rol), u.durum === 'active' ? 'Etkin' : 'Kapalı', zaman(u.eklenme)]));
}

const OKU = (ofis, tarih, kipli) => `${ofis.name}: veri teslimi
Hazırlanma: ${zaman(tarih)} (Türkiye saati)

okunur/       Türkçe başlıklı listeler. Excel ile açılır: ilanlar (açıklamalarıyla), müşteriler, talepler, görüşmeler, görevler,
              randevular, sunumlar, üyeler ve fotoğraf listesi.
fotograflar/  Yüklediğiniz özgün fotoğraflar; her ilanın klasörü ilan numarasıyla adlandırılır.
marka/        Logo ve diğer marka görselleri.
tablolar/     Bütün kayıtlar, tablo tablo (CSV). Site metinleri, blog, ayarlar ve geçmiş kayıtları da buradadır.
json/         Aynı kayıtların başka bir programa aktarmak için eksiksiz hâli.
dosyalar/     Sitede gösterilen küçültülmüş görseller ve öteki dosyalar.
icerik.json   İçindekiler: kayıt sayıları, dosya özetleri ve pakete konmayan alanlar.

Notlar
- ${gizlilikNotu(kipli)}
- Hücrenin başındaki ' işareti, Excel'in metni formül sanmasını önler; verinin parçası değildir.
- Excel bir hücrede en çok 32.767 karakter gösterir ve telefonun başındaki 0'ı gizleyebilir. Tam değer json/ klasöründedir.
`;

await calistir(async () => {
  const f = bayraklar(process.argv.slice(2), { 'kisa-ad': 'deger', kimlik: 'deger', cikti: 'deger', 'canli-onay': 'deger' });
  if (!f.cikti) throw new Dur('--cikti=<yeni klasör> gerekli');
  const cikti = path.resolve(f.cikti);
  const ret = ciktiReddi(cikti) ?? hedefReddi(process.env, f['canli-onay']);
  if (ret) throw new Dur(ret);
  const kimlik = f.kimlik;
  const kaynak = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host;
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  await ayniKurulum(db);
  const ofis = await ofisOku({ kimlik, kisaAd: f['kisa-ad'] });
  if (!ofis) throw new Dur('bu kimlikte ofis yok');
  const kapsam = kapsamiDogrula(await katalogOku());
  // Okunamazsa kip yok sayılır: uyarı müşteri verisini de anar
  const kip = await db.rpc('public_site_only', { p_org: kimlik });

  // Yarım paket tam sanılmasın: ayrı adla hazırlanır, bitince asıl adını alır; hata olursa kaldırılır (kişisel veri ortada kalmaz)
  const gecici = `${cikti}.eksik-${process.pid}`;
  mkdirSync(path.dirname(cikti), { recursive: true });
  mkdirSync(gecici, { mode: 0o700 });
  try {
    for (const d of ['okunur', 'tablolar', 'json']) mkdirSync(path.join(gecici, d), { mode: 0o700 });
    const hazirlanma = new Date();
    const veri = await kayitlariYaz(gecici, kapsam, kimlik);
    const dosyalar = paketYerleri(veri);
    await dosyalariIndir(gecici, db, dosyalar);
    okunurYaz(gecici, veri, dosyalar);
    writeFileSync(path.join(gecici, 'OKU-BENI.txt'), `\ufeff${OKU(ofis, hazirlanma, kip.data === true).replaceAll('\n', '\r\n')}`, { mode: 0o600 });

    const { eksik, uygulama } = eksikDosyalar({ ...veri, dosyalar });
    const tablolar = kapsam.kapsam.map((t) => {
      const k = veri.kararlar.get(t.ad);
      const { n, h, disarida } = veri.ozetler.get(t.ad);
      return { ad: t.ad, satir: n, ozet: h, teslim: k.dahil, ...(k.neden ? { neden: k.neden } : {}), ...(k.haric.length ? { haric_sutunlar: k.haric } : {}), ...(k.dahil && disarida ? { haric_satir: disarida } : {}) };
    });
    const paketDosyalari = [];
    for (const g of readdirSync(gecici, { recursive: true, withFileTypes: true })) {
      if (!g.isFile()) continue;
      const tam = path.join(g.parentPath, g.name);
      paketDosyalari.push({ yol: path.relative(gecici, tam).split(path.sep).join('/'), boyut: statSync(tam).size, sha256: await dosyaOzeti(tam) });
    }
    paketDosyalari.sort((a, b) => (a.yol < b.yol ? -1 : 1));
    const listele = (l) => l.map(({ kova, yol, boyut, etiket, surum, sha256, paket_yolu }) => ({ kova, yol, boyut, etiket, surum, sha256, paket_yolu }));
    const icerik = {
      bicim: PAKET_BICIMI,
      hazirlanma: hazirlanma.toISOString(),
      kaynak,
      ofis: { kimlik, kisa_ad: ofis.slug, ad: ofis.name },
      tablolar,
      // depo_dosyalari silmede depodan kaldırılacak listedir; başka ofisin de gösterdiği dosya yalnız kopyalanır
      depo_dosyalari: listele(dosyalar.filter((d) => !d.ortak)),
      ortak_dosyalar: listele(dosyalar.filter((d) => d.ortak)),
      eksik_dosyalar: eksik,
      uygulama_gorselleri: uygulama,
      disarida_birakilanlar: [
        'Platformun iç kayıtları ve ofis üyesinin üründe okuyamadığı alanlar (tablolar listesinde "teslim": false ve "haric_sutunlar")',
        'Elle dönem uzatmanın platformdaki iç kaydı: tür ve düzeltme işlem kayıtları ("haric_satir"), özgün değer, belge numarası ve yazan; ödeme satırında geçerli tür, tutar ve ödeme tarihi vardır',
        'Parolalar, oturumlar, iki adımlı doğrulama kayıtları ve bütün jetonlar',
        'Başka ofislerin kayıtları; ortak üyelerin öteki ofislerdeki üyeliği ve verisi',
        'Ofisin üyesi olmayan kişilerin (KARAYS yöneticisi gibi) kimlik numarası: alan boş bırakılır, satır ve sütun durur; ayrılmış üyenin ve hesabı daha önce silinmiş kişinin kayıtta geçen numarası kalır',
        'Üyelerin hesap telefonu (hesap sahibinin kendi bilgisi)',
        'Ofise bağlanmamış platform işlem kayıtları (giriş denemeleri gibi)',
      ],
      paket_dosyalari: paketDosyalari,
    };
    const yazi = `${JSON.stringify(icerik, null, 2)}\n`;
    writeFileSync(path.join(gecici, 'icerik.json'), yazi, { mode: 0o600 });
    writeFileSync(path.join(gecici, 'icerik.json.sha256'), `${ozet(yazi)}  icerik.json\n`, { mode: 0o600 });
    renameSync(gecici, cikti);

    console.info(`✓ Teslim paketi: ${cikti}`);
    console.info(`  ofis ${ofis.slug} · ${kimlik} · kaynak ${kaynak}`);
    for (const t of tablolar) if (t.satir) console.info(`  ${t.teslim ? '•' : '–'} ${t.ad}: ${t.satir}${t.teslim ? '' : ` (teslim edilmedi: ${t.neden})`}`);
    console.info(`  dosya: ${dosyalar.length} (${(dosyalar.reduce((a, d) => a + d.boyut, 0) / 1048576).toFixed(1)} MB)`);
    if (uygulama.length) console.info(`  uygulamanın örnek görselini kullanan kayıt: ${uygulama.length} (ofise ait dosya değil)`);
    if (eksik.length) console.warn(`! PAKET EKSİK: ${eksik.length} görselin dosyası depoda bulunamadı (icerik.json › eksik_dosyalar). Silme bu durumda durur.`);
    console.info(`  içerik listesinin özeti (tutanağa yazın): ${ozet(yazi)}`);
  } catch (e) {
    rmSync(gecici, { recursive: true, force: true });
    throw e;
  }
});
