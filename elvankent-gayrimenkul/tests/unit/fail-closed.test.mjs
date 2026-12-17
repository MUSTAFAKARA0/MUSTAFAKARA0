/**
 * S-14 (alt küme):
 *   FC-01… medya bakım cron'u (src/app/api/cron/media-cleanup/route.ts) bir adım hata verdiğinde artık "ok: true / 200"
 *          dönmez; adımlar loglanmaya devam eder, yanıt 500 ve hatalı adımların listesidir. Süre bütçesi, şema eksikliği
 *          (RPC yok) ve elle incelenecek güvensiz öğeler hata sayılmaz (her gün kırmızı alarm üretmesinler).
 *   FC-20… yeni kullanıcı plan ön kontrolü (createMember): org_usage / org_entitlement okunamazsa kontrol ATLANMAZ, işlem
 *          reddedilir (kapalı varsayılan). Tek istisna: org_entitlement fonksiyonu henüz kurulmamışsa (bekleyen migration,
 *          PGRST202) — o durumda kısıtlı mod zaten yoktur; kullanıcı limiti org_usage ile denetlenir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanupFailures } from '@/modules/media/cleanup-status';
import { memberPlanPrecheck } from '@/modules/platform/plan-precheck';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const clean = () => ({
  staleFailed: 0,
  queue: { claimed: 3, removed: 3, failed: 0, unsafe: 0, doneFailed: 0 },
  auditPurgeError: false,
  presentationsPurgeError: false,
  stray: { removed: 0, failed: 0, unsafe: 0, calls: 1, passesCompleted: [] },
});

describe('medya bakım cron sonucu', () => {
  test('FC-01 hatasız çalışma: hata listesi boş', () => {
    assert.deepEqual(cleanupFailures(clean()), []);
  });
  test('FC-02 her adımın hatası ayrı ayrı görünür', () => {
    const cases = [
      [{ staleFailed: 2 }, 'stale_media_cleanup_failed'],
      [{ queue: { ...clean().queue, error: 'queue_claim_failed' } }, 'queue_claim_failed'],
      [{ queue: { ...clean().queue, failed: 1 } }, 'queue_remove_failed'],
      [{ queue: { ...clean().queue, doneFailed: 4 } }, 'queue_done_failed'],
      [{ auditPurgeError: true }, 'audit_purge_failed'],
      [{ presentationsPurgeError: true }, 'presentations_purge_failed'],
      [{ stray: { ...clean().stray, error: 'stray_list_failed' } }, 'stray_list_failed'],
      [{ stray: { ...clean().stray, error: 'stray_list_timeout' } }, 'stray_list_timeout'],
      [{ stray: { ...clean().stray, failed: 7 } }, 'stray_remove_failed'],
    ];
    for (const [patch, code] of cases) assert.deepEqual(cleanupFailures({ ...clean(), ...patch }), [code], code);
  });
  test('FC-03 birden çok hata birlikte bildirilir', () => {
    const r = cleanupFailures({ ...clean(), staleFailed: 1, auditPurgeError: true, stray: { ...clean().stray, failed: 1 } });
    assert.deepEqual(r, ['stale_media_cleanup_failed', 'audit_purge_failed', 'stray_remove_failed']);
  });
  test('FC-04 hata sayılmayanlar: süre bütçesi, atlanan (RPC yok / kapalı) adım, güvensiz öğe', () => {
    const r = cleanupFailures({
      ...clean(),
      queue: { skipped: true, claimed: 0, removed: 0, failed: 0, unsafe: 2, timeBudgetHit: true, doneFailed: 0 },
      stray: { skipped: true, removed: 0, failed: 0, unsafe: 5, calls: 0, passesCompleted: [], stalled: ['media-public'] },
    });
    assert.deepEqual(r, []);
  });

  const route = read('src/app/api/cron/media-cleanup/route.ts');
  test('FC-10 rota: hata varsa 500 ve ok:false; denetim kaydı temizliğinin hatası artık yok sayılmaz', () => {
    assert.match(route, /const failures = cleanupFailures\(\{/);
    assert.match(route, /ok: failures\.length === 0/);
    assert.match(route, /\{ status: failures\.length === 0 \? 200 : 500 \}/);
    assert.match(route, /const purged = await service\.rpc\('purge_old_audit_logs', \{ p_days: 730 \}\);\n\s+if \(purged\.error\) console\.error\(/);
    assert.match(route, /if \(doneError\) \{\n\s+doneFailed \+= doneIds\.length;/);
    assert.doesNotMatch(route, /Response\.json\(\{ ok: true,/);
    assert.match(route, /if \(failures\.length\) console\.error\('\[media-cleanup\] run finished with errors', \{ failures \}\);/);
  });
});

const usageOk = { data: { limits: { users: 5 }, usage: { users: 2 } }, error: null };
const entOk = { data: [{ can_write: true }], error: null };
const missingEnt = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.org_entitlement(p_org) in the schema cache' } };

describe('yeni kullanıcı plan ön kontrolü', () => {
  test('FC-20 limit altında ve yazma hakkı varken izin', () => {
    assert.equal(memberPlanPrecheck(usageOk, entOk), null);
    assert.equal(memberPlanPrecheck({ data: { limits: { users: null }, usage: { users: 99 } }, error: null }, entOk), null, 'sınırsız plan');
  });
  test('FC-21 limit doluysa ve kısıtlı modda ret (önceki davranış)', () => {
    assert.equal(memberPlanPrecheck({ data: { limits: { users: 2 }, usage: { users: 2 } }, error: null }, entOk), 'plan_limit_users');
    assert.equal(memberPlanPrecheck(usageOk, { data: [{ can_write: false }], error: null }), 'subscription_restricted');
  });
  test('FC-22 AÇIK KAPANDI: org_usage hatası / boş yanıt artık kontrolü atlamaz', () => {
    assert.equal(memberPlanPrecheck({ data: null, error: { code: '57014', message: 'timeout' } }, entOk), 'precheck_unavailable');
    assert.equal(memberPlanPrecheck({ data: null, error: null }, entOk), 'precheck_unavailable');
    assert.equal(memberPlanPrecheck({ data: 'x', error: null }, entOk), 'precheck_unavailable');
  });
  test('FC-23 org_entitlement hatası (fonksiyon VAR ama okunamadı) ret; fonksiyon hiç yoksa kısıtlı mod da yoktur', () => {
    assert.equal(
      memberPlanPrecheck(usageOk, { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } }),
      'precheck_unavailable',
    );
    assert.equal(
      memberPlanPrecheck(usageOk, { data: null, error: { code: '42883', message: 'function org_entitlement does not exist' } }),
      'precheck_unavailable',
    );
    assert.equal(memberPlanPrecheck(usageOk, missingEnt), null);
    // Fonksiyon yoksa bile kullanıcı limiti denetlenir
    assert.equal(memberPlanPrecheck({ data: { limits: { users: 1 }, usage: { users: 1 } }, error: null }, missingEnt), 'plan_limit_users');
  });
  test('FC-24 org_entitlement boş dizi (ofis kaydı yok) ret', () => {
    assert.equal(memberPlanPrecheck(usageOk, { data: [], error: null }), 'precheck_unavailable');
  });

  const src = read('src/app/actions/admin-users.ts');
  // Dilim createMemberLegacy gövdesine bağlanır: başlangıç o bildirim, bitiş bir sonraki üst düzey function/export bildirimi.
  const legacyStart = src.indexOf('async function createMemberLegacy(');
  const nextDecl = src.slice(legacyStart + 1).search(/\n(?:\/\*\*[^\n]*\*\/\n)?(?:export\s+)?(?:async\s+)?function\s/);
  const fn = legacyStart >= 0 && nextDecl >= 0 ? src.slice(legacyStart, legacyStart + 1 + nextDecl) : '';
  test('FC-30a dilim gerçekten createMemberLegacy gövdesini kapsar (başka fonksiyona taşmaz)', () => {
    assert.ok(legacyStart >= 0 && nextDecl > 0, 'createMemberLegacy ve sonraki bildirim bulunmalı');
    assert.match(fn, /^async function createMemberLegacy\(/);
    assert.ok(fn.includes('memberPlanPrecheck(') && fn.includes('service.auth.admin.createUser('));
    assert.doesNotMatch(fn, /export async function|async function resendMemberInvitation|async function updateMemberRole/);
    assert.ok(fn.trimEnd().endsWith('}'));
  });
  test('FC-30 createMember ön kontrolü hesap açılmadan önce çalışır ve hatayı yutmaz', () => {
    const pre = fn.indexOf('memberPlanPrecheck(');
    assert.ok(pre > 0 && pre < fn.indexOf('service.auth.admin.createUser('));
    assert.match(fn, /const usage = await ctx\.supabase\.rpc\('org_usage', \{ p_org: ctx\.org\.id \}\);/);
    assert.match(fn, /const entitlement = await ctx\.supabase\.rpc\('org_entitlement', \{ p_org: ctx\.org\.id \}\);/);
    assert.match(fn, /if \(denial\) throw new ActionError\(PLAN_PRECHECK_MESSAGE\[denial\], denial\);/);
    assert.doesNotMatch(fn, /fonksiyon yoksa kontrol atlanır/);
  });
});
