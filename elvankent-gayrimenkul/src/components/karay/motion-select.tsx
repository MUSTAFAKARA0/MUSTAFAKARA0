'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { applyLevel, parseSnapshot, readSnapshot, SERVER_SNAPSHOT, subscribeMotion, writeLevel } from '@/components/karay/motion-state';
import type { MotionLevel } from '@/lib/motion/level';
import { MOBILE_MAX } from '@/lib/motion/level';

const LEVELS: readonly { level: MotionLevel; label: string }[] = [
  { level: 0, label: 'Hareket seviyesi 0: animasyonları durdur' },
  { level: 1, label: 'Hareket seviyesi 1: yalnızca geçişler' },
  { level: 2, label: 'Hareket seviyesi 2: kaydırma animasyonları' },
  { level: 3, label: 'Hareket seviyesi 3: imleç etkileri' },
];

/**
 * Hareket seviyesi seçici (0-3, WCAG 2.2.2). 0 tüm animasyon ve geçişleri kapatır (data-motion="off"); "hareketi azalt" sistem
 * ayarında yalnızca 0 seçilebilir; dar ekran / az çekirdek / dokunmatik cihazda seviye 3 devre dışıdır (title ile açıklanır).
 * Tercih saklanır; saklanan değer sayfa açılırken satır içi betikle (page.tsx) hidratasyondan önce uygulanır.
 */
export function MotionSelect({ className }: { className?: string }) {
  const snap = useSyncExternalStore(subscribeMotion, readSnapshot, () => SERVER_SNAPSHOT);
  const { level, max, reduced } = parseSnapshot(snap);
  // Yalnızca İSTEMCİ ölçümü uygulanır (sunucu anlık görüntüsü hidratasyonda değil): açılış betiği yazmış olsa da, yumuşak gezinmeyle
  // (betik yeniden çalışmaz) ya da tercih/ekran değişince öznitelik doğru kalır.
  useEffect(() => applyLevel(parseSnapshot(readSnapshot()).level), [snap]);
  return (
    <div className={['ky-mo', className].filter(Boolean).join(' ')}>
      <span className="ky-mo__lab ky-mono">
        Hareket{reduced ? ' (sistem: azaltılmış)' : ''}
      </span>
      <div className="ky-mo__set" role="group" aria-label="Hareket seviyesi">
        {LEVELS.map(({ level: v, label }) => {
          const disabled = reduced ? v !== 0 : v > max;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={v === level}
              aria-label={label}
              disabled={disabled}
              title={reduced ? 'Sistem ayarı hareketi azaltıyor' : disabled ? `Bu cihazda en fazla seviye ${max}` : undefined}
              onClick={() => writeLevel(v)}
            >
              {v}
            </button>
          );
        })}
      </div>
      {max < 3 && !reduced && <p className="ky-mo__cap">Seviye 3 bu cihazda sınırlı: dar ekran ({MOBILE_MAX} px altı), en fazla 4 çekirdek ya da dokunmatik ekran.</p>}
    </div>
  );
}
