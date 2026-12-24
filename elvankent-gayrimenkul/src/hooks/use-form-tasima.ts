'use client';

import { useEffect, useRef } from 'react';
import { al, birak, DIL_OLAYI } from '@/lib/form-tasima';

/**
 * Formun dil değişiminde korunması (lib/form-tasima). `topla` dil değişmeden hemen önce çağrılır (null → taşınacak şey yok),
 * `uygula` yeni dildeki form kurulunca bir kez. `id` iki dilde aynı olmalı ve formu tekil tanımalıdır.
 */
export function useFormTasima<V>(id: string, topla: () => V | null, uygula: (veri: V) => void) {
  const son = useRef({ topla, uygula });
  useEffect(() => {
    son.current = { topla, uygula };
  });
  useEffect(() => {
    const veri = al<V>(id);
    if (veri !== null) son.current.uygula(veri);
    const onDil = () => {
      const v = son.current.topla();
      if (v !== null) birak(id, v);
    };
    window.addEventListener(DIL_OLAYI, onDil);
    return () => window.removeEventListener(DIL_OLAYI, onDil);
  }, [id]);
}
