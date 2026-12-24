#!/usr/bin/env node
/**
 * Gösterim ofisi (YALNIZ YEREL): alıcıya ürünü anlatmak için dolu, tamamen kurgusal bir emlak ofisi.
 *
 *   node --env-file=.env.local scripts/seed-vitrin.mjs           # siler ve yeniden kurar (yalnız kendi ofisi ve kullanıcıları)
 *   node --env-file=.env.local scripts/seed-vitrin.mjs --purge   # yalnız siler
 *   node --env-file=.env.local scripts/seed-vitrin.mjs --varsayilan   # + yerelde varsayılan ofis yapar: panelde paylaşım
 *                                                                #   bağlantısı ve QR açılır (--purge işareti en eski ofise, yani seed.sql ofisine verir)
 *   DEFAULT_TENANT_SLUG=cinar-ornek npm run dev                  # http://localhost:3000 bu ofisin sitesi olur
 *
 * İçerik: 24 ilan (20 yayında), 28 müşteri, talepler, satış aşamaları, görevler, randevular, arama kriterleri, bunlardan doğan
 * eşleşmeler, 30 günlük ziyaret hareketi ve bir Akıllı Sunum. Tarihler çalıştırma anına göredir: panel her kurulumda günceldir.
 *
 * Gerçek kişi, telefon, e-posta, adres YOK: soyadlar uydurma, telefonlar 0555 000 00 00 aralığında, e-postalar @example.test,
 * konum yalnız ilçe / mahalle. Görseller depodaki kodla çizilmiş public/demo illüstrasyonlarıdır (scripts/generate-assets.mjs).
 * Canlıda ÇALIŞMAZ: scripts/demo-guard.mjs. `org.demo` hakkı verildiği için ofis gerçek kişiye e-posta göndermez (yalnız .test adresleri).
 */
import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { demoRefusal } from './demo-guard.mjs';

const refusal = demoRefusal(process.env);
if (refusal) {
  console.error(`Gösterim ofisi kurulmadı: ${refusal}`);
  process.exit(2);
}
const SLUG = 'cinar-ornek';
const PREFIX = 'CNR';
const NAME = 'Çınar Örnek Gayrimenkul';
const DAY = 86_400_000;
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const PASSWORD = process.env.DEMO_SEED_PASSWORD || `Vitrin-${randomBytes(9).toString('base64url')}-7a`;
const at = (days, hour) => {
  if (hour === undefined) return new Date(Date.now() + days * DAY).toISOString();
  // Gün ve saat İstanbul'a göredir (UTC+3): gece yarısından sonra kurulunca da "bugün" doğru gündür
  const d = new Date(Date.now() + days * DAY + 3 * 3_600_000);
  d.setUTCHours(hour, 0, 0, 0);
  return new Date(d.getTime() - 3 * 3_600_000).toISOString();
};
const must = (where, res) => {
  if (res.error) {
    console.error(`HATA (${where}): ${res.error.message}`);
    process.exit(1);
  }
  return res.data;
};
/** Ofis ve ilan kimlikleri sabittir: yeniden kurulunca çalışan sunucunun önbelleğindeki site verisi geçerli kalır */
const fixedId = (key) => {
  const h = createHash('sha256').update(`vitrin:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const email = (label) => `vitrin-${label}@example.test`;
const phone = (n) => `0555 000 ${String(Math.floor(n / 100)).padStart(2, '0')} ${String(n % 100).padStart(2, '0')}`;

/** Yalnız bu betiğin ofisi (ad + org.demo işareti) ve vitrin-*@example.test kullanıcıları silinir */
async function purge() {
  const org = must('ofis ara', await db.from('organizations').select('id').eq('slug', SLUG).maybeSingle());
  if (org) {
    const mark = must('işaret', await db.from('org_feature_grants').select('feature_key').eq('organization_id', org.id).eq('feature_key', 'org.demo').eq('enabled', true));
    if (!mark.length) {
      console.error(`HATA: "${SLUG}" adlı ofis bu betiğin ofisi değil (org.demo işareti yok); silinmedi`);
      process.exit(1);
    }
    must('ofis sil', await db.from('organizations').delete().eq('id', org.id));
    // --varsayilan ile alınmışsa varsayılan ofis işareti en eski ofise (seed.sql) geri döner
    const other = must('varsayılan ara', await db.from('organizations').select('id').eq('is_default', true).maybeSingle());
    const oldest = other ? null : must('ilk ofis', await db.from('organizations').select('id').order('created_at').limit(1).maybeSingle());
    if (oldest) must('varsayılanı geri ver', await db.from('organizations').update({ is_default: true }).eq('id', oldest.id));
  }
  for (let page = 1; page < 50; page++) {
    const { users } = must('kullanıcılar', await db.auth.admin.listUsers({ page, perPage: 200 }));
    for (const u of users.filter((x) => /^vitrin-[a-z0-9]+@example\.test$/.test(x.email ?? ''))) must('kullanıcı sil', await db.auth.admin.deleteUser(u.id));
    if (users.length < 200) break;
  }
}

const MEMBERS = [
  ['sahip', 'owner', 'Defne Çınarörnek'],
  ['yonetici', 'admin', 'Kerem Düşseloğlu'],
  ['danisman1', 'agent', 'Ezgi Masalcıgil'],
  ['danisman2', 'agent', 'Onur Hayalsever'],
];
const ROOMS = { daire: ['apartment-facade', 'living-room', 'kitchen', 'bedroom', 'bathroom', 'balcony-view'], ev: ['house-garden', 'living-room', 'kitchen', 'bedroom', 'bathroom'], villa: ['villa', 'living-room', 'kitchen', 'bedroom', 'bathroom', 'house-garden'], dubleks: ['duplex-facade', 'living-room', 'kitchen', 'bedroom', 'balcony-view'], ofis: ['office', 'apartment-facade'], dukkan: ['shop'], arsa: ['land', 'field'] };
const ALT = { 'apartment-facade': 'Bina dış cephesi', 'living-room': 'Salon', kitchen: 'Mutfak', bedroom: 'Yatak odası', bathroom: 'Banyo', 'balcony-view': 'Balkon manzarası', 'house-garden': 'Bahçe', villa: 'Villa dış cephesi', 'duplex-facade': 'Dubleks dış cephesi', office: 'Ofis alanı', shop: 'Dükkan cephesi', land: 'Arsa', field: 'Arazi' };
/** [başlık, tür, görsel seti, satış/kira, fiyat, para, ilçe, mahalle, brüt m², oda, salon, yaş, kat, toplam kat, durum, yayın günü, ek] */
const LISTINGS = [
  ['Elvankent’te Site İçinde Ferah 3+1 Daire', 'daire', 'daire', 'sale', 5_450_000, 'TRY', 'etimesgut', 'elvankent', 145, 3, 1, 6, '4', 9, 'published', 12, { is_featured: true, dropTo: 5_150_000 }],
  ['Eryaman’da Göl Manzaralı 4+1 Daire', 'daire', 'daire', 'sale', 7_900_000, 'TRY', 'etimesgut', 'eryaman', 185, 4, 1, 3, '8', 12, 'published', 5, { is_featured: true, views: ['gol', 'sehir'] }],
  ['Bağlıca’da Yeni Binada 2+1 Daire', 'daire', 'daire', 'sale', 3_950_000, 'TRY', 'etimesgut', 'baglica', 98, 2, 1, 1, '2', 6, 'published', 2, {}],
  ['Göksu Parkı Yakınında 3+1 Ara Kat', 'daire', 'daire', 'sale', 5_850_000, 'TRY', 'etimesgut', 'goksu', 140, 3, 1, 8, '5', 10, 'published', 21, { views: ['park'] }],
  ['Güzelkent’te Bahçe Katı 3+1 Daire', 'daire', 'daire', 'sale', 4_700_000, 'TRY', 'etimesgut', 'guzelkent', 130, 3, 1, 14, 'bahce', 5, 'published', 33, {}],
  ['Çankaya’da Merkezi Konumda 3+1 Daire', 'daire', 'daire', 'sale', 9_250_000, 'TRY', 'cankaya', null, 150, 3, 1, 18, '3', 6, 'published', 9, { is_featured: true, dropTo: 8_950_000 }],
  ['Yenimahalle’de Metroya Yakın 2+1 Daire', 'daire', 'daire', 'sale', 4_150_000, 'TRY', 'yenimahalle', null, 105, 2, 1, 22, '2', 4, 'published', 27, {}],
  ['Çankaya’da Şehir Manzaralı Rezidans Dairesi', 'rezidans', 'daire', 'sale', 385_000, 'USD', 'cankaya', null, 120, 2, 1, 2, '17', 26, 'published', 7, { views: ['sehir'] }],
  ['Bağlıca’da Bahçeli Müstakil Ev', 'mustakil-ev', 'ev', 'sale', 11_500_000, 'TRY', 'etimesgut', 'baglica', 240, 4, 1, 9, null, 2, 'published', 16, {}],
  ['Yapracık’ta Havuzlu 5+2 Villa', 'villa', 'villa', 'sale', 24_750_000, 'TRY', 'etimesgut', 'yapracik', 420, 5, 2, 4, 'villa', 3, 'published', 11, { is_featured: true }],
  ['Eryaman’da Teraslı Çatı Dubleksi', 'dubleks', 'dubleks', 'sale', 8_400_000, 'TRY', 'etimesgut', 'eryaman', 210, 4, 1, 7, '7', 8, 'published', 19, {}],
  ['Elvankent’te Kiralık 3+1 Daire', 'daire', 'daire', 'rent', 32_000, 'TRY', 'etimesgut', 'elvankent', 135, 3, 1, 10, '3', 8, 'published', 4, {}],
  ['Eryaman’da Eşyalı Kiralık 1+1 Daire', 'daire', 'daire', 'rent', 21_500, 'TRY', 'etimesgut', 'eryaman', 65, 1, 1, 5, '6', 12, 'published', 1, { is_furnished: true }],
  ['Çankaya’da Kiralık 2+1 Daire', 'daire', 'daire', 'rent', 38_000, 'TRY', 'cankaya', null, 100, 2, 1, 15, '4', 7, 'published', 14, {}],
  ['Yenimahalle’de Kiralık Ofis Katı', 'ofis', 'ofis', 'rent', 55_000, 'TRY', 'yenimahalle', null, 180, null, null, 12, '2', 6, 'published', 23, {}],
  ['Etimesgut’ta Cadde Üzeri Satılık Dükkan', 'dukkan', 'dukkan', 'sale', 6_900_000, 'TRY', 'etimesgut', 'piyade', 90, null, null, 16, 'zemin', 5, 'published', 30, { usage_status: 'kiracili' }],
  ['Sincan’da Konut İmarlı Köşe Arsa', 'konut-arsasi', 'arsa', 'sale', 8_200_000, 'TRY', 'sincan', null, 640, null, null, null, null, null, 'published', 25, { zoning_status: 'konut' }],
  ['Sincan’da Yola Cepheli Tarla', 'tarla', 'arsa', 'sale', 3_400_000, 'TRY', 'sincan', null, 5200, null, null, null, null, null, 'published', 40, { zoning_status: 'tarla' }],
  ['Keçiören’de Yatırımlık 2+1 Daire', 'daire', 'daire', 'sale', 3_250_000, 'TRY', 'kecioren', null, 95, 2, 1, 20, '1', 4, 'published', 36, { investment_suitable: true, usage_status: 'kiracili' }],
  ['Etimesgut’ta Geniş Cepheli Mağaza', 'dukkan', 'dukkan', 'rent', 72_000, 'TRY', 'etimesgut', 'topcu', 160, null, null, 8, 'zemin', 4, 'published', 8, {}],
  ['Elvankent’te 3+1 Daire', 'daire', 'daire', 'sale', 4_980_000, 'TRY', 'etimesgut', 'elvankent', 138, 3, 1, 11, '6', 9, 'sold', 55, {}],
  ['Göksu’da Kiralık 2+1 Daire', 'daire', 'daire', 'rent', 27_000, 'TRY', 'etimesgut', 'goksu', 102, 2, 1, 9, '2', 8, 'rented', 48, {}],
  ['Eryaman’da Yeni Portföy 3+1 Daire', 'daire', 'daire', 'sale', 6_100_000, 'TRY', 'etimesgut', 'eryaman', 142, 3, 1, 5, '9', 12, 'pending', null, {}],
  ['Bağlıca’da Taslak 4+1 Daire', 'daire', 'daire', 'sale', 7_350_000, 'TRY', 'etimesgut', 'baglica', 178, 4, 1, 0, '5', 7, 'draft', null, {}],
];
const FIRST = ['Ayça', 'Bora', 'Ceyda', 'Deniz', 'Ekin', 'Figen', 'Güney', 'Hale', 'Ilgın', 'Kaan', 'Lale', 'Mert', 'Nehir', 'Ozan', 'Pelin', 'Rüzgar', 'Selin', 'Tuna', 'Umay', 'Yiğit', 'Zeynep', 'Arda', 'Bade', 'Cem', 'Duru', 'Efe', 'Gökçe', 'İdil'];
const LAST = ['Örnekoğlu', 'Kurgusever', 'Masalcıgil', 'Düşselli', 'Hayalören', 'Denemegil', 'Öykücüer'];
/** Arama kriterleri: [müşteri sırası, başlık, satış/kira, kategori, ilçe, mahalle, alt, üst, odalar] */
const CRITERIA = [
  [0, 'Elvankent’te aileye 3+1', 'sale', 'konut', 'etimesgut', 'elvankent', 4_500_000, 5_500_000, [3]],
  [1, 'Eryaman’da geniş daire', 'sale', 'konut', 'etimesgut', 'eryaman', 7_000_000, 8_500_000, [4]],
  [2, 'İlk ev 2+1', 'sale', 'konut', 'etimesgut', null, null, 4_200_000, [2]],
  [3, 'Göksu çevresi 3+1', 'sale', 'konut', 'etimesgut', 'goksu', 5_000_000, 6_000_000, [3]],
  [4, 'Çankaya merkezi 3+1', 'sale', 'konut', 'cankaya', null, 8_000_000, 9_500_000, [3]],
  [5, 'Kiralık 3+1 aile', 'rent', 'konut', 'etimesgut', null, null, 35_000, [3]],
  [6, 'Kiralık küçük daire', 'rent', 'konut', 'etimesgut', 'eryaman', null, 23_000, [1]],
  [7, 'Çankaya kiralık 2+1', 'rent', 'konut', 'cankaya', null, null, 40_000, [2]],
  [8, 'Yatırımlık arsa', 'sale', 'arsa', 'sincan', null, null, 9_000_000, null],
  [9, 'Cadde üstü dükkan', 'sale', 'ticari', 'etimesgut', null, null, 7_500_000, null],
  [10, 'Bahçeli ev', 'sale', 'konut', 'etimesgut', 'baglica', 9_000_000, 12_500_000, [4]],
  [11, 'Batıkent çevresi 3+1', 'sale', 'konut', 'yenimahalle', null, 4_000_000, 5_000_000, [3]],
  [12, 'Keçiören 3+1', 'sale', 'konut', 'kecioren', null, null, 4_000_000, [3]],
  [13, 'Eryaman 3+1 yeni bina', 'sale', 'konut', 'etimesgut', 'eryaman', null, 6_000_000, [3]],
];
/** Talepler: [müşteri, ilan sırası, durum, amaç, kaynak, gün önce, mesaj, tahmini değer] */
const LEADS = [
  [0, 0, 'appointment', 'buy', 'listing', 6, 'Hafta sonu görebilir miyim?', 5_150_000],
  [1, 1, 'meeting', 'buy', 'listing', 4, 'Göl manzaralı daire için bilgi almak istiyorum.', 7_900_000],
  [2, 2, 'new', 'buy', 'website', 0, 'Krediye uygun mu?', null],
  [3, 3, 'contacted', 'buy', 'phone', 9, 'Göksu çevresinde 3+1 arıyoruz.', 5_850_000],
  [4, 5, 'follow_up', 'buy', 'listing', 15, 'Fiyatta pazarlık payı var mı?', 9_000_000],
  [5, 11, 'new', 'rent', 'whatsapp', 0, 'Ay sonunda taşınmak istiyoruz.', null],
  [6, 12, 'appointment', 'rent', 'qr', 2, 'Afişteki kodu okuttum, görmek istiyorum.', null],
  [7, 13, 'contacted', 'rent', 'listing', 3, 'Evcil hayvan kabul ediliyor mu?', null],
  [8, 16, 'meeting', 'buy', 'phone', 11, 'İmar durumunu öğrenmek istiyorum.', 8_200_000],
  [9, 15, 'follow_up', 'buy', 'contact_form', 18, 'Kira getirisi hakkında bilgi verir misiniz?', 6_900_000],
  [10, 8, 'appointment', 'buy', 'listing', 5, 'Bahçeli ev arıyoruz.', 11_500_000],
  [11, null, 'new', 'buy', 'website', 1, 'Batıkent tarafında 3+1 var mı?', null],
  [12, null, 'contacted', 'buy', 'phone', 7, 'Keçiören’de 3+1 arıyorum.', null],
  [13, 1, 'new', 'buy', 'listing', 1, 'Yeni bina olması önemli.', null],
  [14, 9, 'meeting', 'buy', 'listing', 8, 'Villayı yerinde görmek isteriz.', 24_000_000],
  [15, 14, 'contacted', 'rent', 'website', 10, 'Ofis için otopark var mı?', null],
  [16, null, 'new', 'sell', 'contact_form', 2, 'Dairemi satmak istiyorum, değerleme yapar mısınız?', null],
  [17, 6, 'follow_up', 'buy', 'listing', 20, 'Metroya yürüme mesafesi önemli.', 4_150_000],
  [18, 7, 'meeting', 'buy', 'website', 6, 'Döviz ile ödeme mümkün mü?', null],
  [19, 18, 'contacted', 'buy', 'phone', 12, 'Yatırım amaçlı düşünüyorum.', 3_250_000],
  [20, 20, 'won', 'buy', 'listing', 62, 'Daireyi beğendik.', 4_980_000],
  [21, 21, 'won', 'rent', 'listing', 50, 'Hemen taşınabiliriz.', 324_000],
  [22, 4, 'lost', 'buy', 'listing', 34, 'Bahçe katı düşünüyoruz.', 4_700_000],
  [23, 10, 'lost', 'buy', 'website', 28, 'Teraslı daire arıyoruz.', 8_400_000],
];
/** Görevler: [başlık, gün, saat | null (gün boyu), öncelik, müşteri, ilan, danışman, durum] */
const TASKS = [
  ['Elvankent daire gösterimi hazırlığı', 0, 11, 'high', 0, 0, 1, 'open'],
  ['Haftalık portföy raporunu gözden geçir', 0, 17, 'normal', null, null, 0, 'open'],
  ['Kira sözleşmesi taslağını gönder', 0, 14, 'normal', 6, 12, 2, 'open'],
  ['Göl manzaralı daire için geri ara', 0, 16, 'high', 1, 1, 1, 'open'],
  ['Villa için gösterim saatini teyit et', 0, null, 'normal', 14, 9, 2, 'open'],
  ['Fiyat teklifini ilet', -1, 17, 'high', 4, 5, 1, 'open'],
  ['Eksik fotoğrafları iste', -3, null, 'normal', null, 23, 2, 'open'],
  ['Tapu fotokopisini al', 1, 10, 'normal', 8, 16, 1, 'open'],
  ['Değerleme için yerinde inceleme', 2, 13, 'high', 16, null, 2, 'open'],
  ['Kredi ön onayını sor', 2, null, 'normal', 2, 2, 1, 'open'],
  ['Yeni portföyün onayını kontrol et', 3, 11, 'low', null, 22, 1, 'open'],
  ['Benzer ilanları gönder', 4, null, 'normal', 11, null, 2, 'open'],
  ['Ay sonu portföy toplantısı', 6, 9, 'normal', null, null, 0, 'open'],
  ['Arsa imar belgesini paylaş', -2, 12, 'normal', 8, 16, 1, 'done'],
  ['Kiracı referansını ara', -4, 15, 'normal', 21, 21, 2, 'done'],
  ['Satış sonrası teşekkür araması', -8, 11, 'low', 20, 20, 1, 'done'],
];

async function main() {
  // Ofis eklenmeden önce: yeni modül tabloları yoksa hiçbir şey yazılmaz (yarım ofis kalmaz)
  for (const table of ['org_feature_grants', 'plan_features', 'pipeline_stages', 'search_criteria', 'tasks', 'match_events', 'collection_items']) {
    const { error } = await db.from(table).select('*').limit(1);
    if (error) {
      console.error(`Gösterim ofisi kurulmadı: "${table}" okunamadı (${error.message}). Tablo yoksa önce yerel veritabanına supabase/pending dosyalarını uygulayın (SETUP.md › Yerel Supabase, 8. adım).`);
      process.exit(2);
    }
  }
  await purge();
  if (process.argv.includes('--purge')) return console.log('Gösterim ofisi kaldırıldı.');
  const clash = must('önek', await db.from('organizations').select('slug').eq('reference_prefix', PREFIX).maybeSingle());
  if (clash) {
    console.error(`HATA: ilan no öneki ${PREFIX} başka ofiste (${clash.slug})`);
    process.exit(1);
  }

  const org = must('ofis', await db.from('organizations').insert({ id: fixedId('ofis'), slug: SLUG, name: NAME, reference_prefix: PREFIX, status: 'active' }).select('id').single()).id;
  // Önce demo işareti: bu ofis hiçbir adımda gerçek kişiye e-posta göndermez
  must('demo işareti', await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.demo', enabled: true, reason: 'Gösterim ofisi (kurgusal veri)' }));
  must('ayarlar', await db.from('organization_settings').insert({
    organization_id: org, display_name: NAME, short_name: 'Çınar Örnek', tagline: 'Kurgusal gösterim ofisi', primary_color: '#14532d', accent_color: '#b45309',
    description: 'Bu site KARAYS gösterimi için hazırlanmış kurgusal bir emlak ofisidir; ilanlar gerçek değildir.', service_area: 'Ankara',
    phone: phone(1), whatsapp: phone(1), email: email('ofis'), address_city: 'Ankara', address_district: 'Etimesgut',
  }));
  must('abonelik', await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active', renewal_at: at(320) }));
  // Paket matrisi kapalı kurulumda da (yerel varsayılan) kurumsal paketin özellikleri açık olsun: genel ayara dokunmadan, yalnız bu ofise hak
  const planKeys = must('paket özellikleri', await db.from('plan_features').select('feature_key').eq('plan_id', 'kurumsal'));
  must('özellik hakları', await db.from('org_feature_grants').insert(planKeys.map((f) => ({ organization_id: org, feature_key: f.feature_key, enabled: true, reason: 'Gösterim ofisi' }))));

  const team = [];
  for (const [label, role, name] of MEMBERS) {
    const { user } = must(`kullanıcı ${label}`, await db.auth.admin.createUser({ email: email(label), password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } }));
    must('profil', await db.from('profiles').update({ full_name: name }).eq('id', user.id));
    must(`üye ${label}`, await db.from('organization_members').insert({ organization_id: org, user_id: user.id, role, status: 'active' }));
    team.push(user.id);
  }
  const agent = (i) => team[2 + (i % 2)];

  const types = Object.fromEntries(must('türler', await db.from('property_types').select('id, slug, category')).map((t) => [t.slug, t]));
  const districts = Object.fromEntries(must('ilçeler', await db.from('districts').select('id, slug, city_id, cities!inner()').eq('cities.slug', 'ankara')).map((d) => [d.slug, d]));
  // Mahalle adı ilçeler arasında yinelenir ("Cumhuriyet"): yalnız vitrinin ilçeleri okunur, anahtar ilçe/mahalledir
  const hoodRows = must('mahalleler', await db.from('neighborhoods').select('id, slug, district_id').in('district_id', [...new Set([...LISTINGS.map((l) => l[6]), ...CRITERIA.map((c) => c[4])])].map((d) => districts[d].id)));
  const hoodId = (district, hood) => (hood ? hoodRows.find((h) => h.district_id === districts[district].id && h.slug === hood).id : null);
  const features = Object.fromEntries(must('özellikler', await db.from('features').select('id, key')).map((f) => [f.key, f.id]));

  // Müşteri ve kriterler ilanlardan ÖNCE: eşleşmeler, ilan yayına girince gerçek tetikleyiciyle doğar
  const customers = [];
  for (const [i, first] of FIRST.entries()) {
    const lead = LEADS.find((l) => l[0] === i);
    const c = must(`müşteri ${i}`, await db.from('customers').insert({
      organization_id: org, full_name: `${first} ${LAST[i % LAST.length]}`, phone: phone(100 + i), email: email(`musteri${i + 1}`), source: lead?.[4] ?? 'manual', kvkk_consent_at: at(-(lead?.[5] ?? 30)),
      assigned_to: agent(i), customer_type: lead?.[3] === 'rent' ? 'tenant' : lead?.[3] === 'sell' ? 'seller' : i % 9 === 8 ? 'investor' : 'buyer', lifecycle_stage: lead?.[2] === 'won' ? 'client' : lead ? 'active' : 'prospect',
      preferred_contact: ['phone', 'whatsapp', 'email'][i % 3], created_at: at(-(lead?.[5] ?? 30 + i)), created_by: agent(i),
    }).select('id').single());
    customers.push(c.id);
  }
  for (const [c, title, listing, category, district, hood, min, max, rooms] of CRITERIA) {
    const row = must(`kriter ${title}`, await db.from('search_criteria').insert({
      organization_id: org, customer_id: customers[c], title, listing_type: listing, category, location_any: false, budget_min: min, budget_max: max, currency: 'TRY', room_counts: rooms, source: 'panel', status: 'active',
      priority: c < 3 ? 'high' : 'normal', created_by: agent(c),
    }).select('id').single());
    must('kriter konumu', await db.from('search_criteria_locations').insert({ criteria_id: row.id, organization_id: org, city_id: districts[district].city_id, district_id: districts[district].id, neighborhood_id: hoodId(district, hood) }));
  }

  const props = [];
  for (const [i, l] of LISTINGS.entries()) {
    const [title, type, set, listing, price, currency, district, hood, gross, rooms, living, age, floor, floors, status, days, extra] = l;
    const { dropTo, ...rest } = extra;
    const home = types[type].category === 'konut';
    const p = must(`ilan ${title}`, await db.from('properties').insert({
      id: fixedId(`ilan-${i}`), organization_id: org, title, slug: '', reference_no: '', listing_type: listing, property_type_id: types[type].id, category: types[type].category, status, is_demo: true, price, currency,
      description: `${title}. ${home ? 'Aydınlık odaları ve kullanışlı planıyla günlük yaşama hazır; ulaşım, okul ve alışveriş noktalarına yakın.' : 'Konumu ve ulaşım bağlantılarıyla kullanıma ve yatırıma uygun.'}\n\nBu ilan KARAYS gösterimi için hazırlanmış kurgusal bir kayıttır; gerçek bir mülkü temsil etmez.`,
      city_id: districts[district].city_id, district_id: districts[district].id, neighborhood_id: hoodId(district, hood), gross_m2: gross, net_m2: home ? Math.round(gross * 0.86) : null, room_count: rooms, living_room_count: living,
      building_age: age, floor, total_floors: floors, ...(home ? { bathroom_count: rooms > 3 ? 2 : 1, balcony_count: 1, heating: 'kombi-dogalgaz', has_elevator: (floors ?? 0) > 4, parking: rooms > 2 ? 'kapali' : 'acik', in_complex: rooms > 2, credit_eligible: listing === 'sale', dues: listing === 'sale' ? 1200 : 900 } : {}),
      ...(listing === 'rent' ? { deposit: price * 2 } : {}), deed_status: types[type].category === 'arsa' ? 'arsa-tapulu' : 'kat-mulkiyeti', usage_status: 'bos', facades: ['guney', 'bati'], show_on_homepage: Boolean(rest.is_featured), ...rest,
      created_by: agent(i), created_at: at(-(days ?? 1) - 2), published_at: days === null ? null : at(-days),
    }).select('id').single());
    props.push(p.id);
    // Dairelerde kapak sırayla değişir: liste tek görselden oluşmaz
    const cover = set === 'daire' ? [0, 1, 5, 2][i % 4] : 0;
    const shots = [ROOMS[set][cover], ...ROOMS[set].filter((_, k) => k !== cover)];
    must('görseller', await db.from('media_assets').insert(shots.map((img, k) => ({
      property_id: p.id, organization_id: org, kind: 'property_photo', status: 'ready', public_base: `/demo/${img}`, variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, mime_type: 'image/webp', alt_text: `${ALT[img]} (illüstrasyon)`, sort_order: k, is_cover: k === 0, original_filename: `${img}.webp`,
    }))));
    if (home) must('özellik', await db.from('property_features').insert(['ankastre_mutfak', 'celik_kapi', 'pvc_isicam', 'market', 'okul', 'otobus', ...(rooms > 2 ? ['ebeveyn_banyosu', 'guvenlik_24', 'oyun_parki'] : [])].map((k) => ({ property_id: p.id, feature_id: features[k] }))));
    if (status === 'published') {
      // "Fiyat düştü" yalnız 24 saatten uzun yayında kalmış fiyata göre yazılır: ilk fiyat dönemi yayın gününden başlatılır (gösterimde
      // elle yapılan indirim de görünür). price_drop_rule uygulanmamış yerelde tablo yoktur; düşüşü eski kural yazar
      const { error } = await db.from('property_public_prices').insert({ property_id: p.id, price, currency, listing_type: listing, started_at: at(-days), run_started_at: at(-days) });
      if (error && !['42P01', 'PGRST205'].includes(error.code)) must('fiyat dönemi', { error });
    }
    if (dropTo) must('fiyat', await db.from('properties').update({ price: dropTo }).eq('id', p.id));
  }

  const stages = Object.fromEntries(must('aşamalar', await db.from('pipeline_stages').select('id, system_key').eq('organization_id', org)).map((s) => [s.system_key, s.id]));
  const leads = [];
  for (const [c, prop, status, intent, source, days, message, value] of LEADS) {
    const closed = status === 'won' || status === 'lost';
    const row = must(`talep ${c}`, await db.from('leads').insert({
      organization_id: org, customer_id: customers[c], property_id: prop === null ? null : props[prop], status: closed ? 'follow_up' : status, intent, source, message, assigned_to: status === 'new' && c % 2 ? null : agent(c), created_at: at(-days, 10 + (c % 8)),
    }).select('id').single());
    leads[c] = row.id;
    if (closed || value) {
      must(`talep aşaması ${c}`, await db.from('leads').update({
        ...(closed ? { stage_id: stages[status], outcome: status } : {}), ...(status === 'lost' ? { lost_reason: c % 2 ? 'price' : 'changed_mind' } : {}), ...(value ? { expected_value: value } : {}), priority: value > 8_000_000 ? 'high' : 'normal',
      }).eq('id', row.id));
    }
    if (status !== 'new') {
      must('etkinlik', await db.from('lead_activities').insert({ organization_id: org, lead_id: row.id, kind: ['call', 'whatsapp', 'meeting'][c % 3], body: ['Telefonda görüşüldü, bilgi verildi.', 'İlan bağlantısı ve fotoğraflar gönderildi.', 'Ofiste görüşüldü; bütçe ve konum netleştirildi.'][c % 3], created_by: agent(c), created_at: at(-Math.max(days - 1, 0)) }));
    }
  }

  const APPTS = [[0, 0, 0, 15, 'confirmed'], [6, 12, 0, 18, 'confirmed'], [10, 8, 1, 11, 'confirmed'], [14, 9, 2, 14, 'requested'], [1, 1, 3, 12, 'requested'], [4, 5, 5, 16, 'confirmed'], [18, 7, 6, 13, 'requested'], [8, 16, -3, 11, 'completed'], [3, 3, -6, 15, 'completed'], [20, 20, -58, 12, 'completed']];
  for (const [c, prop, day, hour, status] of APPTS) {
    must('randevu', await db.from('appointments').insert({ organization_id: org, customer_id: customers[c], lead_id: leads[c] ?? null, property_id: props[prop], scheduled_at: at(day, hour), duration_minutes: 45, status, assigned_to: agent(c), note: 'Yer gösterimi', confirmed_at: status === 'requested' ? null : at(day - 1), completed_at: status === 'completed' ? at(day) : null, created_by: agent(c) }));
  }
  for (const [title, day, hour, priority, c, prop, who, status] of TASKS) {
    must(`görev ${title}`, await db.from('tasks').insert({ organization_id: org, title, due_at: at(day, hour ?? 12), all_day: hour === null, priority, status, customer_id: c === null ? null : customers[c], property_id: prop === null ? null : props[prop], assigned_to: who === 0 ? team[0] : team[1 + who], completed_at: status === 'done' ? at(day) : null, created_by: team[0], created_at: at(Math.min(day, 0) - 2) }));
  }

  // 30 günlük ziyaret hareketi: gün sayısı belirlenimci (aynı kurulum aynı eğriyi verir)
  const live = props.slice(0, 20);
  const events = [];
  const stats = Object.fromEntries(live.map((id) => [id, { property_id: id, organization_id: org, view_count: 0, phone_click_count: 0, whatsapp_click_count: 0, favorite_count: 0, share_count: 0 }]));
  const COLUMN = { view: 'view_count', phone_click: 'phone_click_count', whatsapp_click: 'whatsapp_click_count', favorite_add: 'favorite_count', share: 'share_count' };
  for (let day = 29; day >= 0; day--) {
    for (const [i, id] of live.entries()) {
      if (LISTINGS[i][15] < day) continue;
      const views = 2 + ((i * 7 + day * 5) % 6) + (LISTINGS[i][16].is_featured ? 4 : 0);
      for (let v = 0; v < views; v++) {
        const kind = v === 0 && (i + day) % 4 === 0 ? 'whatsapp_click' : v === 0 && (i + day) % 5 === 0 ? 'phone_click' : v === 1 && (i + day) % 6 === 0 ? 'favorite_add' : 'view';
        events.push({ property_id: id, organization_id: org, event_type: kind, session_hash: createHash('sha256').update(`vitrin-${day}-${(i * 3 + v) % 40}`).digest('hex'), created_at: new Date(Date.now() - day * DAY - ((v * 37 + i * 11) % 600) * 60_000).toISOString() });
        stats[id][COLUMN[kind]]++;
      }
    }
  }
  for (let i = 0; i < events.length; i += 500) must('ziyaret', await db.from('property_events').insert(events.slice(i, i + 500)));
  must('ziyaret toplamı', await db.from('property_stats').upsert(Object.values(stats), { onConflict: 'property_id' }));

  // Akıllı Sunum: bağlantı anahtarı yalnız burada bir kez yazdırılır (veritabanında özeti durur)
  const token = randomBytes(24).toString('base64url');
  const col = must('sunum', await db.from('collections').insert({ organization_id: org, customer_id: customers[0], title: 'Elvankent ve çevresi 3+1 seçkisi', message: 'Bütçenize ve istediğiniz konuma göre seçtim. Beğendiklerinizi işaretleyebilirsiniz.', token, created_by: agent(0), expires_at: at(30) }).select('id').single());
  must('sunum ilanları', await db.from('collection_items').insert([0, 3, 4, 1].map((k, n) => ({ organization_id: org, collection_id: col.id, property_id: props[k], sort_order: n, note: n === 0 ? 'Okula ve parka yürüme mesafesinde' : null }))));

  if (process.argv.includes('--varsayilan')) {
    must('eski varsayılan', await db.from('organizations').update({ is_default: false }).eq('is_default', true));
    must('yeni varsayılan', await db.from('organizations').update({ is_default: true }).eq('id', org));
  }

  const count = async (table) => (await db.from(table).select('*', { count: 'exact', head: true }).eq('organization_id', org)).count;
  const summary = {};
  for (const t of ['properties', 'customers', 'leads', 'appointments', 'tasks', 'search_criteria', 'match_events', 'collections', 'property_events']) summary[t] = await count(t);
  console.log(`Gösterim ofisi kuruldu: ${NAME}`);
  console.log(JSON.stringify(summary));
  console.log(`Site: DEFAULT_TENANT_SLUG=${SLUG} ile sunucuyu başlatın → http://localhost:3000`);
  console.log(`Sunum: http://localhost:3000/s#${token}`);
  console.log(`Kullanıcılar: ${MEMBERS.map(([l, r]) => `${email(l)} (${r})`).join(', ')}`);
  if (!process.env.DEMO_SEED_PASSWORD) console.log(`Şifre (yalnız yerel, bu çalıştırma): ${PASSWORD}`);
}

await main();
