/**
 * KB-xx · Konsol düğmelerinde bağlantı kopması: yanıt gelmeyen işlem sessiz kalmaz (ekran: tests/e2e/konsol-baglanti.spec.ts).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUTCOME_UNKNOWN, reachServer, TRY_AGAIN } from '@/components/common/reach-server';

const KOK = new URL('../../', import.meta.url).pathname;
const oku = (p) => readFileSync(join(KOK, p), 'utf8');
const firlat = (e) => async () => {
  throw e;
};

describe('reachServer', () => {
  test('KB-01 sunucunun yanıtı (başarı ya da ret) aynen döner', async () => {
    for (const r of [{ ok: true, data: { id: 1 }, message: 'Kaydedildi.' }, { ok: false, error: 'Yetkiniz yok.', code: 'forbidden' }]) {
      assert.equal(await reachServer(async () => r), r);
    }
  });
  test('KB-01 yanıt gelmezse "yapılmış olabilir" sonucu döner; yinelenmesi zararsız işlemde "tekrar deneyin"', async () => {
    const kopuk = firlat(new TypeError('Failed to fetch'));
    assert.deepEqual(await reachServer(kopuk), { ok: false, error: OUTCOME_UNKNOWN, code: 'network' });
    assert.match(OUTCOME_UNKNOWN, /yapılmış olabilir\. Sayfayı yenileyip/);
    assert.doesNotMatch(OUTCOME_UNKNOWN, /tekrar deneyin|kaydedilmedi/);
    assert.equal((await reachServer(kopuk, TRY_AGAIN)).error, TRY_AGAIN);
    assert.equal((await reachServer(firlat(new Error('Connection closed.')))).ok, false);
  });
  test('KB-01 yönlendirme yutulmaz', async () => {
    const yon = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/platform/giris;307;' });
    await assert.rejects(reachServer(firlat(yon)), (e) => e === yon);
  });
});

describe('KB-02 konsolda korumasız sunucu işlemi yok', () => {
  const dosyalar = [
    ...readdirSync(join(KOK, 'src/components/platform'), { recursive: true }).filter((f) => f.endsWith('.tsx')).map((f) => `src/components/platform/${f}`),
    'src/components/panel/action-controls.tsx',
    'src/components/site-editor/site-actions.tsx',
    'src/components/domains/domain-manager.tsx',
  ];
  /** İşlemi ActionButton çalıştırır (koruma orada) ya da satır zaten reachServer'ın içindedir */
  const DOLAYLI = new Set(['sendOwnerInvitationAction', 'revokeOwnerInvitationAction', 'reopenOrgSetupAction', 'signOutPlatform']);

  test('istemci dosyalarında her işlem çağrısı reachServer ile yapılır', () => {
    let cagri = 0;
    for (const d of dosyalar) {
      const s = oku(d);
      if (!s.startsWith("'use client'")) continue;
      const adlar = [...s.matchAll(/^import \{([^}]+)\} from '@\/app\/actions\/[^']+';/gm)].flatMap((m) => m[1].split(',').map((a) => a.trim()).filter((a) => a && !a.startsWith('type ')));
      for (const satir of s.split('\n')) {
        for (const ad of [...adlar, 'action', 'onSave', 'actions.add', 'call']) {
          if (!new RegExp(`(?<![\\w.])${ad.replace('.', '\\.')}\\(`).test(satir)) continue;
          if (DOLAYLI.has(ad)) continue;
          cagri += 1;
          assert.match(satir, /reachServer\(/, `${d}: ${satir.trim()}`);
        }
      }
    }
    assert.ok(cagri >= 20, `taranan çağrı: ${cagri}`);
    assert.match(oku('src/components/platform/owner-invitation.tsx'), /action=\{send\}[\s\S]*action=\{revoke\}/);
    assert.match(oku('src/components/platform/org-setup-card.tsx'), /<ActionButton\s[^>]*?action=\{\(\) => reopenOrgSetupAction/);
    assert.match(oku('src/components/platform/sign-out-button.tsx'), /reachServer\(async \(\) => \{\s+await signOutPlatform\(\);/);
  });
});
