'use client';

import { useSyncExternalStore } from 'react';
import { KaroMascot } from '@/components/brand/karo-mascot';
import { parseSnapshot, readSnapshot, SERVER_SNAPSHOT, subscribeMotion } from '@/components/karay/motion-state';

/** KARO'nun KARAYS sayfası sürümü: hareketli poz yalnızca hareket seviyesi >= 2 iken oynar (0-1: sabit poz). Diğer yüzeylerde KaroMascot doğrudan kullanılır. */
export function KarayKaro(props: Omit<React.ComponentProps<typeof KaroMascot>, 'animate'>) {
  const { level } = parseSnapshot(useSyncExternalStore(subscribeMotion, readSnapshot, () => SERVER_SNAPSHOT));
  return <KaroMascot {...props} animate={level >= 2} />;
}
