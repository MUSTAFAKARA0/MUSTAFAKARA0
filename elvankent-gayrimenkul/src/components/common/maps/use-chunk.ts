'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * Tembel parça (harita bileşeni). React.lazy inmeyen parçada bütün sayfayı hata ekranına düşürür ve hatayı saklar; burada
 * yalnız `failed` döner, `retry` parçayı yeniden ister. `load` sabit bir işlev olmalıdır.
 */
export function useChunk<T extends object>(load: () => Promise<T>, enabled: boolean): { chunk: T | null; failed: boolean; retry: () => void } {
  const [chunk, setChunk] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    load().then(
      (value) => {
        if (live) setChunk(value);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [load, enabled, attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { chunk, failed, retry };
}
