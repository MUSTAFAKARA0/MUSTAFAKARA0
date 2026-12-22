/**
 * S-7: hassas yönetici işlemleri (başka bir üyenin şifresini / iki adımlı doğrulamasını sıfırlama) denetim kaydı yazılamadan
 * sessizce tamamlanmaz. logSecurityEvent başarısızlığı yutar (oturum açma gibi düşük değerli olaylar için doğru davranış);
 * hassas işlemler logSecurityEventStrict kullanır: geri alınamaz adımdan ÖNCE "girişim" kaydı yazılır, yazılamazsa işlem yapılmaz.
 *   AS-01… yazıcı (src/platform/audit-write.ts): başarı true, RPC hatası / fırlatma false; parametreler eksiksiz gider
 *   AS-10… kaynak: audit.ts sıkı ve gevşek iki yol sunar; admin-users.ts sıfırlamada sıkı yolu doğru sırada kullanır
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writeSecurityEvent } from '@/platform/audit-write';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const fakeService = (result) => {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (result instanceof Error) throw result;
      return result;
    },
  };
};

const quiet = async (fn) => {
  const warn = console.warn;
  const error = console.error;
  const lines = [];
  console.warn = (...a) => lines.push(a.join(' '));
  console.error = (...a) => lines.push(a.join(' '));
  try {
    return { value: await fn(), lines };
  } finally {
    console.warn = warn;
    console.error = error;
  }
};

describe('yazıcı (writeSecurityEvent)', () => {
  test('AS-01 başarılı yazım true döner; tüm parametreler (boşlar null) gönderilir', async () => {
    const s = fakeService({ error: null });
    const ok = await writeSecurityEvent(s, { orgId: 'o1', action: 'user.reset_attempt', actorId: 'a1', targetType: 'user', targetId: 't1' });
    assert.equal(ok, true);
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].name, 'log_security_event');
    assert.deepEqual(s.calls[0].args, {
      p_org: 'o1',
      p_action: 'user.reset_attempt',
      p_actor: 'a1',
      p_target_type: 'user',
      p_target_id: 't1',
      p_target_label: null,
      p_metadata: {},
      p_ip_hash: null,
    });
  });

  test('AS-02 RPC hatası false döner (yalnız hata kodu loglanır)', async () => {
    const s = fakeService({ error: { code: '42501', message: 'permission denied for x@y.z' } });
    const { value, lines } = await quiet(() => writeSecurityEvent(s, { orgId: null, action: 'user.reset_attempt' }));
    assert.equal(value, false);
    assert.ok(lines.some((l) => l.includes('42501')));
    assert.ok(
      lines.every((l) => !l.includes('x@y.z')),
      'hata iletisi (kişisel veri içerebilir) loglanmaz',
    );
  });

  test('AS-03 istemci fırlatırsa (ağ hatası) false döner, hata yukarı taşmaz', async () => {
    const s = fakeService(new Error('fetch failed'));
    const { value } = await quiet(() => writeSecurityEvent(s, { orgId: null, action: 'user.reset_attempt' }));
    assert.equal(value, false);
  });
});

describe('kaynak: audit.ts ve admin-users.ts', () => {
  const audit = read('src/platform/audit.ts');
  test('AS-10 audit.ts: gevşek yol (logSecurityEvent) ve sıkı yol (logSecurityEventStrict) aynı yazıcıyı kullanır', () => {
    assert.match(audit, /export async function logSecurityEvent\(event: SecurityEvent\): Promise<void>/);
    assert.match(audit, /export async function logSecurityEventStrict\(event: SecurityEvent\): Promise<boolean>/);
    assert.equal((audit.match(/writeSecurityEvent\(service as unknown as AuditRpcClient, event\)/g) ?? []).length, 2);
    // Sıkı yol: servis istemcisi yoksa başarısız sayılır (kayıt yazılmadı)
    const strict = audit.slice(audit.indexOf('export async function logSecurityEventStrict'));
    assert.match(strict, /if \(!service\) \{[\s\S]*?return false;/);
  });

  const src = read('src/app/actions/admin-users.ts');
  // Ortak yetki yolu (ret kararı: authorizeMemberReset) + sıfırlama gövdesi (G-SEC-11 M-3)
  const body = src.slice(src.indexOf('async function authorizeMemberReset('), src.indexOf('export async function resetMemberPassword'));
  test('AS-11 sıfırlama: girişim kaydı ret kararından SONRA, geri alınamaz adımdan (performMemberReset) ÖNCE sıkı yolla yazılır', () => {
    const denial = body.indexOf('memberResetDenial(roles)');
    const attempt = body.indexOf("action: 'user.reset_attempt'");
    const perform = body.indexOf('performMemberReset(');
    assert.ok(denial > 0 && attempt > denial && perform > attempt, 'sıra: ret kararı → girişim kaydı → işlem');
    const between = body.slice(body.indexOf('logSecurityEventStrict', denial), perform);
    assert.match(between, /if \(!attempted\) throw new ActionError\(/, 'girişim kaydı yazılamazsa işlem yapılmaz');
    assert.match(src, /import \{ logSecurityEvent, logSecurityEventStrict \} from '@\/platform\/audit';/);
  });

  test('AS-12 sonuç kaydı da sıkı yolla yazılır; yazılamazsa sessiz kalmaz (geçici şifre loglanmaz)', () => {
    const after = body.slice(body.indexOf('performMemberReset('));
    assert.match(after, /const recorded = await logSecurityEventStrict\(\{\n\s+orgId: ctx\.org\.id,\n\s+action: memberResetAuditAction\(outcome\),/);
    assert.match(after, /if \(!recorded\) console\.error\('\[users\] reset outcome audit failed', \{ kind, ok: outcome\.ok \}\);/);
    assert.doesNotMatch(after, /console\.error\([^)]*temporaryPassword/);
  });

  test('AS-13 girişim kaydının olay adı veritabanı kısıtına uyar ve denetim ekranında etiketlidir', () => {
    assert.match('user.reset_attempt', /^[a-z_]+\.[a-z_]+$/);
    assert.match(read('src/modules/audit/labels.ts'), /case 'user\.reset_attempt':/);
  });
});
