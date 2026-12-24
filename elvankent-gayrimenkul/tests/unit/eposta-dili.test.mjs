/**
 * E-postanın dili alıcının hesabında kayıtlı dildir (profiles.panel_locale); kayıt, sütun ya da anahtar yoksa Türkçedir.
 */
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent("export const resolve = (s, c, n) => n(/^next\\/[a-z]+$/.test(s) ? s + '.js' : s, c);"));
const { dilAnahtari, kisiDili, ofisAlicilari, platformAlicilari } = await import('@/modules/notifications/alici-dili');
const { buildLeadEmail } = await import('@/modules/notifications/lead');
const { buildPasswordResetEmail } = await import('@/modules/notifications/auth-emails');
const { buildMorningDigestEmail, parseDigestCounts } = await import('@/modules/notifications/morning-digest');
const { buildInvitationEmail, buildMemberInviteEmail } = await import('@/modules/platform/invitations/email');
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;

/** Yalnız okunan uçlar: profiles (dil), organization_members, auth.admin.getUserById */
function sahte({ dil = {}, uye = Object.keys(dil), hata = null } = {}) {
  const sorgu = [];
  const tablo = (ad) => {
    const s = { esit: {}, icinde: null };
    const sonuc = () => {
      if (ad === 'organization_members') return { data: uye.map((user_id) => ({ user_id })), error: null };
      if (hata) return { data: null, error: { code: hata } };
      if (s.esit.is_super_admin) return { data: uye.map((id) => ({ id })), error: null };
      return { data: Object.entries(dil).filter(([k, v]) => (!s.icinde || s.icinde.includes(k)) && v === s.esit.panel_locale).map(([id]) => ({ id })), error: null };
    };
    const z = {
      select: () => z, limit: () => z,
      eq: (k, v) => ((s.esit[k] = v), z),
      in: (_, v) => ((s.icinde = v), z),
      maybeSingle: async () => (hata ? { data: null, error: { code: hata } } : { data: { panel_locale: dil[s.esit.id] ?? null }, error: null }),
      then: (f, r) => Promise.resolve(sonuc()).then(f, r),
    };
    return z;
  };
  return { sorgu, from: (ad) => (sorgu.push(ad), tablo(ad)), auth: { admin: { getUserById: async (id) => ({ data: { user: { email: `${id}@Example.test` } } }) } } };
}

describe('EPD alıcının dili', () => {
  let once;
  beforeEach(() => { once = process.env.PANEL_DIL; process.env.PANEL_DIL = '1'; });
  afterEach(() => { if (once === undefined) delete process.env.PANEL_DIL; else process.env.PANEL_DIL = once; });

  test('kayıtlı dil; kayıt, sütun ya da veritabanı yoksa Türkçe', async () => {
    assert.equal(await kisiDili(sahte({ dil: { a: 'en' } }), 'a'), 'en');
    assert.equal(await kisiDili(sahte({ dil: { a: 'tr' } }), 'a'), 'tr');
    assert.equal(await kisiDili(sahte(), 'a'), 'tr');
    for (const kod of ['42703', 'PGRST204', 'XX000']) assert.equal(await kisiDili(sahte({ hata: kod }), 'a'), 'tr');
    assert.equal(await kisiDili(null, 'a'), 'tr');
    assert.equal(await kisiDili({ from: () => { throw new Error('ağ'); } }, 'a'), 'tr');
  });
  test('anahtar kapalıyken veritabanına hiç sorulmaz ve tek Türkçe gönderim yapılır', async () => {
    delete process.env.PANEL_DIL;
    const db = sahte({ dil: { a: 'en' } });
    assert.equal(await kisiDili(db, 'a'), 'tr');
    assert.deepEqual(await ofisAlicilari(db, 'o', ['a@example.test']), [{ dil: 'tr', adresler: ['a@example.test'] }]);
    assert.deepEqual(db.sorgu, []);
  });
  test('alıcılar dile göre ayrılır; hepsi Türkçeyse, sütun yoksa ya da alıcı yoksa tek grup', async () => {
    const adresler = ['a@example.test', 'dis@example.test', 'b@example.test'];
    assert.deepEqual(await ofisAlicilari(sahte({ dil: { a: 'tr', b: 'en' } }), 'o', adresler), [{ dil: 'tr', adresler: ['a@example.test', 'dis@example.test'] }, { dil: 'en', adresler: ['b@example.test'] }]);
    assert.deepEqual(await ofisAlicilari(sahte({ dil: { b: 'en' } }), 'o', ['b@example.test']), [{ dil: 'en', adresler: ['b@example.test'] }]);
    assert.deepEqual(await ofisAlicilari(sahte({ dil: { b: 'en' }, uye: ['a'] }), 'o', adresler), [{ dil: 'tr', adresler }], 'başka ofisin üyesinin dili kullanılmaz');
    for (const db of [sahte({ dil: { a: 'tr' } }), sahte({ dil: { b: 'en' }, hata: '42703' })]) assert.deepEqual(await platformAlicilari(db, adresler), [{ dil: 'tr', adresler }]);
    assert.deepEqual(await ofisAlicilari(sahte(), 'o', []), [{ dil: 'tr', adresler: [] }]);
  });
  test('Türkçe gönderimin tekillik anahtarı değişmez, İngilizcesi ayrıdır', () => {
    assert.equal(dilAnahtari('lead-created/1', 'tr'), 'lead-created/1');
    assert.equal(dilAnahtari('lead-created/1', 'en'), 'lead-created/1/en');
  });
  test('dil alıcıdan gelir: gönderim yerleri işlemi yapanın dilini kullanmaz', () => {
    assert.match(read('app/actions/auth.ts'), /await kisiDili\(service, data\.user\?\.id\)/);
    assert.match(read('app/actions/admin-users.ts'), /await kisiDili\(service, data\.user\?\.id\)/);
    assert.match(read('modules/platform/invitations/member.ts'), /await kisiDili\(service, userId\)/);
    assert.match(read('app/api/cron/morning-digest/route.ts'), /const dil = await kisiDili\(service, run\.user_id\);/);
    // Ekip daveti hesap tablosuna bakmaz (G-4): dili bilinmez, Türkçedir
    assert.doesNotMatch(read('modules/platform/invitations/member-invite.ts'), /alici-dili|panel_locale/);
  });
});

describe('EPD İngilizce metin', () => {
  test('konu, düz metin, gövde ve düğme İngilizce; lang="en"; süre ve koşullar yerinde', () => {
    const link = 'https://x.test/a';
    const lead = { id: 'L1', source: 'website', intent: null, message: null, created_at: '2026-12-01T10:00:00Z', customer: { full_name: 'A', phone: '1', email: 'e' }, property: { title: 'P', reference_no: 'R-1' }, appointments: [{ scheduled_at: '2026-12-05T10:00:00Z' }] };
    const sayilar = { org: 'Office', tasks_enabled: true, overdue_tasks: 1, today_tasks: 2, priority_tasks: 1, today_appointments: 1, new_leads: 1, follow_ups: 1 };
    const postalar = [
      buildLeadEmail({ name: 'Office', panelBaseUrl: 'https://x.test' }, lead, 'full', 'en'),
      buildLeadEmail({ name: 'Office', panelBaseUrl: 'https://x.test' }, lead, 'minimal', 'en'),
      ...['self', 'office_password', 'office_mfa'].flatMap((reason) => [true, false].map((platform) => buildPasswordResetEmail({ link, platform, reason }, 'en'))),
      buildMorningDigestEmail(parseDigestCounts(sayilar), { siteUrl: 'https://x.test', localDate: '2026-12-24' }, 'en'),
      buildInvitationEmail({ organizationName: 'Office', link, expiresAt: '2026-12-30T10:00:00Z' }, 'en'),
      buildMemberInviteEmail({ organizationName: 'Office', roleLabel: 'Agent', link, expiresAt: '2026-12-30T10:00:00Z' }, 'en'),
    ];
    for (const p of postalar) {
      for (const k of ['subject', 'text', 'html']) assert.doesNotMatch(p[k], TURKCE, p.subject);
      assert.match(p.html, /<html lang="en">/);
      assert.ok(!p.subject.includes('http'));
    }
    assert.equal(postalar[0].subject, 'New lead: Appointment request · R-1');
    assert.equal(postalar[3].subject, 'Reset your office panel password');
    assert.match(postalar[7].text, /reset your two-step verification.*previous password no longer works.*set up two-step verification again/);
    assert.equal(postalar[8].subject, 'Good morning · Office · 1 overdue task');
    assert.match(postalar[8].text, /^Your summary for Thursday,? 24 December\./);
    assert.match(postalar[9].text, /used once and is valid until 30\/12\/2026/);
  });
  test('Türkçe ad varsayılanı kişinin dilinde', () => {
    assert.equal(parseDigestCounts({ org: '' , overdue_tasks: 0, today_tasks: 0, priority_tasks: 0, today_appointments: 0, new_leads: 0, follow_ups: 0 }, 'en').org, 'Your office');
  });
});
