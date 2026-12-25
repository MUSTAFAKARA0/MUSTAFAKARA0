/**
 * İşlem kayıtları ekranında hiçbir eylem ham koduyla (ör. "subscription.extended") görünmez.
 * Kodlar elle tutulan bir listeden değil KAYNAKTAN toplanır: supabase/migrations + supabase/pending (write_audit,
 * log_security_event, audit_logs'a doğrudan ekleme) ve src (logSecurityEvent / logSecurityEventStrict). Yeni bir kod
 * etiketsiz eklenirse ya da kod okunamayan biçimde (değişkenle) yazılırsa test düşer.
 *   AL-01… toplama    AL-10… etiket, süzgeç grubu    AL-20… alan adları ve ayrıntı satırı
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { AUDIT_CATEGORIES, describeAudit } from '@/modules/audit/labels';
import { brandSchema } from '@/site-editor/brand-input';

const ROOT = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

/** Kodu değişkenden gelen TS çağrıları: ifade → üretebildiği kodlar (AL-03 kaynağıyla karşılaştırır) */
const DYNAMIC_TS = {
  'memberResetAuditAction(outcome)': ['user.mfa_reset', 'user.password_reset', 'user.reset_link_failed', 'user.mfa_reset_incomplete', 'user.mfa_reset_failed', 'user.password_reset_failed'],
};

const codesIn = (expr) => [...expr.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]);

/** `open` konumundaki ayraçtan başlayıp eşine kadar olan üst düzey virgüllü parçalar (tek tırnaklı metinler atlanır) */
function splitArgs(src, open) {
  const parts = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i < src.length; i += 1) {
    const c = src[i];
    if (c === "'") {
      i = src.indexOf("'", i + 1);
      if (i < 0) break;
    } else if ('([{'.includes(c)) depth += 1;
    else if (')]}'.includes(c)) {
      depth -= 1;
      if (depth === 0) return { parts: [...parts, src.slice(start, i).trim()], end: i };
    } else if (c === ',' && depth === 1) {
      parts.push(src.slice(start, i).trim());
      start = i + 1;
    }
  }
  throw new Error('kapanmayan ayraç');
}

function sqlCodes() {
  const found = new Map();
  const unread = [];
  const add = (expr, file) => {
    const codes = codesIn(expr);
    // p_action: yalnız write_audit / log_security_event gövdelerindeki ortak ekleme (kod çağırandan gelir)
    if (!codes.length && expr !== 'p_action') unread.push(`${file}: ${expr}`);
    for (const c of codes) found.set(c, file);
  };
  for (const dir of ['supabase/migrations', 'supabase/pending']) {
    for (const name of readdirSync(new URL(dir, ROOT)).filter((f) => f.endsWith('.sql'))) {
      const file = `${dir}/${name}`;
      const src = read(file).replace(/--.*$/gm, '');
      for (const m of src.matchAll(/(\bfunction\s+)?\bpublic\.(?:write_audit|log_security_event)\s*\(/gi)) {
        if (m[1]) continue; // tanım ya da grant / revoke
        add(splitArgs(src, m.index + m[0].length - 1).parts[1], file);
      }
      for (const m of src.matchAll(/insert\s+into\s+public\.audit_logs\s*\(/gi)) {
        const cols = splitArgs(src, m.index + m[0].length - 1);
        const values = /^\s*values\s*\(/i.exec(src.slice(cols.end + 1));
        const at = cols.parts.indexOf('action');
        if (!values || at < 0) unread.push(`${file}: audit_logs eklemesi`);
        else add(splitArgs(src, cols.end + values[0].length).parts[at], file);
      }
    }
  }
  return { found, unread };
}

function tsCodes() {
  const found = new Map();
  const unread = [];
  const files = readdirSync(new URL('src', ROOT), { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts'));
  for (const name of files) {
    const file = `src/${name.replaceAll('\\', '/')}`;
    const src = read(file);
    if (/\.rpc\(\s*'(?:write_audit|log_security_event)'/.test(src) && file !== 'src/platform/audit-write.ts') unread.push(`${file}: doğrudan RPC`);
    if (/from\('audit_logs'\)\s*\.(?:insert|upsert)/.test(src)) unread.push(`${file}: doğrudan ekleme`);
    for (const m of src.matchAll(/(function\s+)?\blogSecurityEvent(?:Strict)?\(/g)) {
      if (m[1]) continue;
      const call = src.slice(m.index + m[0].length);
      const expr = /^\s*\{[\s\S]*?\baction:\s*([^\n]*?)(?:,\s|,?\s*\}|,?\n)/.exec(call)?.[1] ?? '?';
      const codes = DYNAMIC_TS[expr] ?? codesIn(expr);
      if (!codes.length) unread.push(`${file}: ${expr}`);
      for (const c of codes) found.set(c, file);
    }
  }
  return { found, unread };
}

const sql = sqlCodes();
const ts = tsCodes();
const ALL = new Map([...sql.found, ...ts.found]);
const describeRow = (action, over = {}) => describeAudit({ action, actor_label: 'A', target_type: null, target_label: null, metadata: {}, ...over });

describe('kodların kaynaktan toplanması', () => {
  test('AL-01 SQL: her yazım okunur (kodu okunamayan çağrı yok)', () => {
    assert.deepEqual(sql.unread, []);
    // Üç yazım biçimi de görülüyor: write_audit, log_security_event, doğrudan ekleme; case ile iki / üç kod
    for (const c of ['site.published', 'subscription.plan_set', 'member_invite.sent', 'domain.removed', 'billing_profile.deleted', 'invitation.resent']) assert.ok(sql.found.has(c), c);
  });

  test('AL-02 TS: her logSecurityEvent çağrısının kodu okunur (değişkenden gelen DYNAMIC_TS listesinde)', () => {
    assert.deepEqual(ts.unread, []);
    for (const c of ['auth.login_failed', 'monitoring.test', 'data.exported', 'user.reset_link_resent', 'user.reset_link_failed']) assert.ok(ts.found.has(c), c);
  });

  test('AL-03 elle listelenen dinamik kodlar kaynağıyla aynı', () => {
    const src = read('src/modules/platform/member-reset.ts');
    const at = src.indexOf('export function memberResetAuditAction');
    const body = src.slice(at, src.indexOf('\n}', at));
    assert.deepEqual([...new Set(codesIn(body))].sort(), [...DYNAMIC_TS['memberResetAuditAction(outcome)']].sort());
  });
});

describe('etiket ve süzgeç grubu', () => {
  test('AL-10 üretilebilen her eylemin Türkçe etiketi var (ham kod görünmez)', () => {
    const raw = [...ALL].filter(([code]) => describeRow(code).text.includes(code)).map(([code, file]) => `${code} (${file})`);
    assert.deepEqual(raw, []);
  });

  test('AL-11 her eylem bir süzgeç grubunda; grupsuz kayıt süzgeçte kaybolmaz', () => {
    const prefixes = Object.values(AUDIT_CATEGORIES).flatMap((c) => c.prefixes);
    assert.deepEqual([...ALL.keys()].filter((code) => !prefixes.some((p) => code.startsWith(p))), []);
  });
});

describe('alan adları ve ayrıntı', () => {
  const columns = (table) => {
    const types = read('src/types/supabase.ts');
    const at = types.indexOf(`\n      ${table}: {\n        Row: {`);
    assert.ok(at > 0, table);
    const row = types.slice(at, types.indexOf('\n        }', at));
    return [...row.matchAll(/^ {10}(\w+):/gm)].map((m) => m[1]);
  };
  // Tetikleyicilerin kayda yazmadığı ya da güncellemede değişmeyen sütunlar (audit_changed_fields, audit_properties, org_billing_profiles_audit)
  const SKIP = new Set([
    'id', 'organization_id', 'created_at', 'updated_at', 'updated_by', 'status_changed_at', 'price_changed_at', 'price_dropped_at', 'price_previous',
    'public_latitude', 'public_longitude', 'location_precision', 'floor_position', 'rooms_label', 'currency', 'published_at', 'deleted_at', 'deleted_by',
  ]);

  test('AL-20 kayda yazılabilen her alanın Türkçe adı var', () => {
    const fields = new Set([
      ...['organization_settings', 'properties', 'org_billing_profiles'].flatMap(columns).filter((f) => !SKIP.has(f)),
      ...Object.keys(brandSchema.shape),
      'notify_new_lead',
      'notify_emails',
      'require_admin_mfa',
    ]);
    assert.ok(fields.size > 80);
    const raw = [...fields].filter((f) => describeRow('settings.updated', { metadata: { fields: [f] } }).detail === `Değişen alanlar: ${f.replace(/_/g, ' ')}`);
    assert.deepEqual(raw, []);
  });

  test('AL-21 abonelik uzatma ve elle olay tahsilat iddiası taşımaz; ret açıkça yazılır', () => {
    const extended = describeRow('subscription.extended', { metadata: { period_end_from: '2027-01-10T09:00:00Z', period_end_to: '2027-02-10T09:00:00Z' } });
    assert.equal(extended.text, 'Abonelik dönemini uzattı');
    assert.match(extended.detail, /2027 → .*2027/);
    const manual = describeRow('subscription.payment_event', { metadata: { provider: 'manual', kind: 'payment_succeeded', result: 'applied' } });
    assert.equal(manual.detail, 'Elle girilen olay · Sonuç: aboneliğe uygulandı');
    assert.doesNotMatch(`${extended.text} ${extended.detail} ${manual.text} ${manual.detail}`, /alındı|tahsil|ödendi/i);
    const rejected = describeRow('subscription.extension_rejected', { metadata: { reason: 'org_not_active', org_status: 'suspended' } });
    assert.match(rejected.text, /reddedildi/);
    assert.equal(rejected.detail, 'Ofis etkin değil (durum: Askıda)');
    assert.equal(describeRow('subscription.extension_type', { metadata: { extension_type: 'free' } }).detail, 'Ücretsiz uzatma');
    assert.equal(describeRow('subscription.extension_type', { metadata: { extension_type: 'bank_transfer' } }).detail, 'Havaleyle ödendi');
    const duzeltme = describeRow('subscription.extension_corrected', { metadata: { extension_type: 'bank_transfer', seq: 1 } });
    assert.deepEqual([duzeltme.text, duzeltme.detail], ['Uzatma kaydına düzeltme ekledi', 'Yeni hâli: Havaleyle ödendi']);
  });

  test('AL-22 davet kaydı e-postadan önce yazılır: "gönderdi" denmez', () => {
    // Sahip daveti de dahil: platform_send_owner_invitation kaydı e-posta sonucundan önce yazar (e-posta gitmeyebilir)
    for (const action of ['member_invite.sent', 'invitation.member_sent', 'invitation.sent', 'invitation.resent']) {
      for (const resent of [false, true]) assert.doesNotMatch(describeRow(action, { target_label: 'a@ornek.test', metadata: { resent } }).text, /gönder/);
    }
  });

  test('AL-23 plan, durum, tema, yetki ve dışa aktarma türü ham değerle görünmez', () => {
    assert.equal(describeRow('subscription.changed', { target_label: 'profesyonel', metadata: { status: 'past_due' } }).detail, 'Plan: Profesyonel · Durum: Ödeme gecikmiş');
    assert.match(describeRow('subscription.trial_plan_changed', { metadata: { plan_from: 'baslangic', plan_to: 'kurumsal' } }).detail, /^Başlangıç → Kurumsal/);
    assert.equal(describeRow('organization.status_changed', { metadata: { from: 'active', to: 'suspended' } }).detail, 'Aktif → Askıda');
    assert.equal(describeRow('site.published', { metadata: { old_theme: 'klasik', new_theme: 'yalin' } }).detail, 'Tema: Klasik → Yalın');
    assert.equal(describeRow('auth.forbidden', { metadata: { permission: 'users.manage' } }).detail, 'Gerekli yetki: Kullanıcı ve rol yönetimi');
    assert.equal(describeRow('site.features_changed', { metadata: { old: {}, new: { dark_mode: true } } }).detail, 'Koyu görünüm: plan → açık');
    for (const t of ['ilanlar', 'musteriler', 'talepler', 'customer', 'talep_radar', 'ekip_analitigi']) {
      const { text } = describeRow('data.exported', { target_type: t });
      assert.ok(t === 'ilanlar' || t === 'talepler' || !text.includes(t), text);
    }
  });

  test('AL-24 marka görselini kaldırma "yüklendi" diye görünmez', () => {
    assert.equal(describeRow('site.branding_uploaded', { target_label: 'Mobil logo kaldırıldı (taslak)' }).text, '“Mobil logo” kaldırıldı (KARAYS)');
    assert.equal(describeRow('site.branding_uploaded', { target_label: 'Mobil logo (taslak)' }).text, '“Mobil logo (taslak)” yüklendi (KARAYS)');
  });
});
