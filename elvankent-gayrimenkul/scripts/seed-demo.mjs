#!/usr/bin/env node
/**
 * P2-0 · Sentetik demo / test ofisleri (YALNIZ YEREL ve CI). Üç paket (Başlangıç, Profesyonel, Kurumsal) için tam hak ofisleri ve
 * Profesyonel paketinde abonelik aşamaları (deneme, ek süre, kısıtlı, askı) için ek ofisler kurar.
 *
 *   node --env-file=.env.local scripts/seed-demo.mjs            # kurar; var olan tam kurulumu değiştirmez (idempotent)
 *   node --env-file=.env.local scripts/seed-demo.mjs --reset    # demo-* ofislerini ve demo kullanıcılarını silip yeniden kurar
 *   node --env-file=.env.local scripts/seed-demo.mjs --purge    # yalnız siler
 *
 * Kurallar (sahip onayı "KI-41 Kabulü ve P2-0" §4):
 *   - Gerçek kişi, telefon, e-posta, adres YOK: adlar uydurma ("Deneme Müşteri 01"), telefonlar 0555 000 0X XX,
 *     e-postalar @example.test (RFC 2606), konum yalnız il/ilçe. tests/security/demo-seed.test.mjs desenle denetler.
 *   - Her demo ofise `org.demo` ofis hakkı verilir: bu ofisler gerçek kişilere e-posta göndermez (src/modules/notifications/demo-guard.ts).
 *   - Yalnız 127.0.0.1 / localhost Supabase kabul edilir; uzak veritabanına bağlanmaz.
 *   - Kullanıcı şifresi DEMO_SEED_PASSWORD'dan; yoksa rastgele üretilir ve yalnız yerelde (CI değil) bir kez yazdırılır.
 */
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error('NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli (yerel .env.local)');
  process.exit(2);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  console.error('Demo tohumu yalnız yerel Supabase ile çalışır (127.0.0.1 / localhost)');
  process.exit(2);
}

const RESET = process.argv.includes('--reset');
const PURGE = process.argv.includes('--purge'); // yalnız siler (testlerin temizliği)
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const generated = !process.env.DEMO_SEED_PASSWORD;
const PASSWORD = process.env.DEMO_SEED_PASSWORD || `Demo-${randomBytes(9).toString('base64url')}-7a`;

/** Ofisler: anahtar, paket, abonelik, ilan no öneki, veri hacmi */
export const DEMO_ORGS = [
  { slug: 'demo-baslangic', name: 'Demo Başlangıç Emlak', plan: 'baslangic', prefix: 'DMBAS', sub: { status: 'active' }, size: 'full' },
  { slug: 'demo-profesyonel', name: 'Demo Profesyonel Emlak', plan: 'profesyonel', prefix: 'DMPRO', sub: { status: 'active' }, size: 'full' },
  { slug: 'demo-kurumsal', name: 'Demo Kurumsal Emlak', plan: 'kurumsal', prefix: 'DMKUR', sub: { status: 'active' }, size: 'full' },
  // Abonelik aşamaları (Profesyonel): tarih göreli, her çalıştırmada aynı aşamayı verir
  { slug: 'demo-pro-deneme', name: 'Demo Deneme Ofisi', plan: 'profesyonel', prefix: 'DMPDE', sub: { status: 'trialing', trial_ends_at: at(10) }, size: 'small' },
  { slug: 'demo-pro-ek-sure', name: 'Demo Ek Süre Ofisi', plan: 'profesyonel', prefix: 'DMPEK', sub: { status: 'active', renewal_at: at(-3) }, size: 'small' },
  { slug: 'demo-pro-kisitli', name: 'Demo Kısıtlı Ofis', plan: 'profesyonel', prefix: 'DMPKS', sub: { status: 'active', renewal_at: at(-12) }, size: 'small' },
  { slug: 'demo-pro-aski', name: 'Demo Askıdaki Ofis', plan: 'profesyonel', prefix: 'DMPAS', sub: { status: 'expired', renewal_at: at(-40) }, size: 'small' },
];
const ROLES = [
  ['sahip', 'owner'],
  ['yonetici', 'admin'],
  ['danisman1', 'agent'],
  ['danisman2', 'agent'],
  ['izleyici', 'viewer'],
];
const FIRST = ['Deneme', 'Örnek', 'Test', 'Sentetik', 'Kurgu'];
const LAST = ['Müşteri', 'Alıcı', 'Kiracı', 'Yatırımcı', 'Satıcı'];
const STATUSES = ['new', 'contacted', 'meeting', 'appointment', 'follow_up', 'closed', 'cancelled'];

const fail = (where, error) => {
  console.error(`HATA (${where}): ${error.message ?? error}`);
  process.exit(1);
};
const must = (where, res) => {
  if (res.error) fail(where, res.error);
  return res.data;
};
const pad = (n) => String(n).padStart(2, '0');
export const demoPhone = (orgIndex, n) => `0555000${orgIndex}${pad(n)}`.slice(0, 11);
const demoEmail = (slug, label) => `${slug}-${label}@example.test`;

async function listDemoUsers() {
  const out = [];
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail('kullanıcı listesi', error);
    out.push(...data.users.filter((u) => /^demo-[a-z-]+-[a-z0-9]+@example\.test$/.test(u.email ?? '')));
    if (data.users.length < 200) break;
  }
  return out;
}

async function reset() {
  // Yalnız demo-* adlı VE org.demo işaretli ofisler silinir (aynı ada sahip gerçek bir ofis yanlışlıkla silinmez)
  const marked = must('demo işaretleri', await db.from('org_feature_grants').select('organization_id').eq('feature_key', 'org.demo').eq('enabled', true));
  const ids = new Set(marked.map((m) => m.organization_id));
  const orgs = must('demo ofisleri', await db.from('organizations').select('id, slug').like('slug', 'demo-%')).filter((o) => ids.has(o.id));
  for (const o of orgs) must(`sil ${o.slug}`, await db.from('organizations').delete().eq('id', o.id));
  for (const u of await listDemoUsers()) {
    const r = await db.auth.admin.deleteUser(u.id);
    if (r.error) fail('kullanıcı sil', r.error);
  }
  console.log(`sıfırlandı: ${orgs.length} ofis`);
}

async function ensureUser(email) {
  const existing = (await listDemoUsers()).find((u) => u.email === email);
  if (existing) return existing.id;
  const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Demo Kullanıcı' } });
  if (error) fail(`kullanıcı ${email}`, error);
  return data.user.id;
}

async function taxonomy() {
  const type = must('emlak tipi', await db.from('property_types').select('id').eq('slug', 'daire').single());
  const districts = must('ilçe', await db.from('districts').select('id, city_id, cities!inner()').eq('cities.slug', 'ankara').order('id').limit(3));
  return { typeId: type.id, districts };
}

async function seedOrg(def, index, tax) {
  let org = must('ofis ara', await db.from('organizations').select('id, slug').eq('slug', def.slug).maybeSingle());
  const fresh = !org;
  if (!org) {
    const clash = must('önek', await db.from('organizations').select('slug').eq('reference_prefix', def.prefix).maybeSingle());
    if (clash) fail(def.slug, new Error(`ilan no öneki ${def.prefix} başka ofiste (${clash.slug}); --reset ya da önek değiştirin`));
    org = must(`ofis ${def.slug}`, await db.from('organizations').insert({ slug: def.slug, name: def.name, reference_prefix: def.prefix, status: 'active' }).select('id, slug').single());
    must('ayarlar', await db.from('organization_settings').insert({ organization_id: org.id, display_name: def.name, email: demoEmail(def.slug, 'ofis') }));
    must('abonelik', await db.from('subscriptions').insert({ organization_id: org.id, plan_id: def.plan, ...def.sub }));
  }
  must('demo işareti', await db.from('org_feature_grants').upsert({ organization_id: org.id, feature_key: 'org.demo', enabled: true, reason: 'P2-0 sentetik demo ofisi (gerçek kişiye e-posta yok)' }, { onConflict: 'organization_id,feature_key' }));

  const members = {};
  // Başlangıç paketinin kullanıcı kotası 3: sahip, danışman, izleyici
  const roles = def.size !== 'full' ? ROLES.slice(0, 1) : def.plan === 'baslangic' ? ROLES.filter(([l]) => ['sahip', 'danisman1', 'izleyici'].includes(l)) : ROLES;
  for (const [label, role] of roles) {
    const id = await ensureUser(demoEmail(def.slug, label));
    members[label] = id;
    const has = must('üyelik', await db.from('organization_members').select('user_id').eq('organization_id', org.id).eq('user_id', id).maybeSingle());
    if (!has) must(`üye ${label}`, await db.from('organization_members').insert({ organization_id: org.id, user_id: id, role, status: 'active' }));
  }
  const counts = def.size === 'full' ? { properties: 12, customers: 20 } : { properties: 2, customers: 3 };
  if (!fresh) {
    // Yarıda kalmış bir önceki kurulum: veri satırları eksikse tamamlamak yerine açıkça durur (--reset ile yeniden kurun)
    const have = (await db.from('customers').select('id', { count: 'exact', head: true }).eq('organization_id', org.id)).count ?? 0;
    if (have !== counts.customers) fail(def.slug, new Error(`önceki kurulum yarım (${have}/${counts.customers} müşteri); --reset ile yeniden kurun`));
    return { slug: def.slug, created: false };
  }

  const props = [];
  for (let i = 1; i <= counts.properties; i++) {
    const d = tax.districts[i % tax.districts.length];
    const row = must(`ilan ${i}`, await db.from('properties').insert({
      organization_id: org.id, title: `Sentetik ilan ${pad(i)} · ${i % 2 ? 'Satılık' : 'Kiralık'} daire`, listing_type: i % 2 ? 'sale' : 'rent',
      property_type_id: tax.typeId, category: 'konut', city_id: d.city_id, district_id: d.id, slug: '', reference_no: '', status: 'draft',
      price: (i % 2 ? 2_500_000 : 18_000) + i * 1000,
    }).select('id').single());
    props.push(row.id);
  }
  const agents = [members.danisman1, members.danisman2].filter(Boolean);
  for (let i = 1; i <= counts.customers; i++) {
    const customer = must(`müşteri ${i}`, await db.from('customers').insert({
      organization_id: org.id, full_name: `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]} ${pad(i)}`,
      phone: demoPhone(index, i), email: demoEmail(def.slug, `musteri${pad(i)}`), source: 'manual', kvkk_consent_at: new Date().toISOString(),
    }).select('id').single());
    must(`talep ${i}`, await db.from('leads').insert({
      organization_id: org.id, customer_id: customer.id, property_id: props[i % props.length] ?? null, status: STATUSES[i % STATUSES.length],
      source: 'manual', intent: i % 2 ? 'buy' : 'rent', message: 'Sentetik talep (gerçek kişi değil).', assigned_to: agents.length ? agents[i % agents.length] : null,
    }));
    if (def.size === 'full' && i <= 5) {
      must(`randevu ${i}`, await db.from('appointments').insert({
        organization_id: org.id, customer_id: customer.id, property_id: props[i % props.length] ?? null, scheduled_at: at(i + 1), status: 'requested',
        assigned_to: agents.length ? agents[i % agents.length] : null,
      }));
    }
    if (def.size === 'full' && i === 1 && def.plan !== 'baslangic') {
      const col = must('seçki', await db.from('collections').insert({ organization_id: org.id, customer_id: customer.id, title: 'Sentetik seçki', token: randomBytes(24).toString('base64url') }).select('id').single());
      must('seçki kalemi', await db.from('collection_items').insert(props.slice(0, 3).map((p, k) => ({ organization_id: org.id, collection_id: col.id, property_id: p, sort_order: k }))));
    }
  }
  return { slug: def.slug, created: true };
}

async function main() {
  if (RESET || PURGE) await reset();
  if (PURGE) return;
  const tax = await taxonomy();
  const results = [];
  for (const [i, def] of DEMO_ORGS.entries()) results.push(await seedOrg(def, i + 1, tax));
  for (const r of results) console.log(`${r.created ? 'kuruldu' : 'vardı  '}  ${r.slug}`);
  if (generated && results.some((r) => r.created) && !process.env.CI) {
    console.log(`Demo kullanıcı şifresi (yalnız yerel, bu çalıştırma): ${PASSWORD}`);
  }
}

await main();
