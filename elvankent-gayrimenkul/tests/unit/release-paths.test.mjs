/**
 * P1-B: yayın yolları. Vercel yalnız production dalını dağıtır; diğer dallar için Preview DERLENMEZ.
 * Neden: Preview ortamı bazı sırları production ile paylaşıyordu (CRON_SECRET, IP_HASH_SALT); PR kodu Vercel'de
 * derlenince bu değerleri derleme ortamında okuyabilirdi. Önizlemeler zaten çalışmıyordu (Supabase değişkenleri yalnız
 * Production'da). Doğrulama GitHub Actions'ta (ci-gate) yapılır. Kural: birden çok desen eşleşirse biri true ise dağıtılır
 * (Vercel belgesi: project-configuration/git-configuration).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PRODUCTION = 'claude/elvankent-real-estate-platform-vxq9dj';
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

describe('vercel.json: yalnız production dalı dağıtılır', () => {
  for (const [ad, file] of [['uygulama (Vercel kök klasörü)', '../../vercel.json'], ['depo kökü', '../../../vercel.json']]) {
    test(ad, () => {
      const cfg = read(file);
      assert.deepEqual(cfg.git?.deploymentEnabled, { '**': false, [PRODUCTION]: true });
      assert.equal(cfg.git?.deploymentEnabled?.[PRODUCTION], true, 'production dağıtımı kapanmamalı');
    });
  }
  test('uygulama yapılandırması bölge ve zamanlanmış görevi korur', () => {
    const cfg = read('../../vercel.json');
    assert.deepEqual(cfg.regions, ['fra1']);
    // P2-C2: sabah özeti günde bir kez (Hobby planı: günlük; saat içinde herhangi bir dakikada). Gönderim ayrıca
    // MORNING_DIGEST_ENABLED=1 ve kullanıcının açık tercihini ister; cron yetkisi CRON_SECRET.
    assert.deepEqual(cfg.crons, [
      { path: '/api/cron/media-cleanup', schedule: '17 3 * * *' },
      { path: '/api/cron/morning-digest', schedule: '5 4 * * *' },
    ]);
    for (const c of cfg.crons) assert.match(c.schedule, /^\d{1,2} \d{1,2} \* \* \*$/, `${c.path}: günde en çok bir kez (ücretsiz plan)`);
  });
});
