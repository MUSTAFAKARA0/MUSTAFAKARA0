'use client';

import { useState } from 'react';

/** Tasarım şeridi için görünür Duraklat / Oynat düğmesi (WCAG 2.2.2): üst kaptaki data-paused özniteliği animasyonu durdurur. Yalnızca şerit hareket ediyorsa (fare + seviye >= 2) görünür. */
export function MarqueePause() {
  const [paused, setPaused] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={paused}
      className="ky-pause"
      onClick={(e) => {
        const next = !paused;
        setPaused(next);
        const wrap = e.currentTarget.closest('.ky-marquee-wrap');
        if (next) wrap?.setAttribute('data-paused', '');
        else wrap?.removeAttribute('data-paused');
      }}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={paused ? 'M8 5l11 7-11 7z' : 'M8 5v14M16 5v14'} />
      </svg>
      Şeridi duraklat
    </button>
  );
}
