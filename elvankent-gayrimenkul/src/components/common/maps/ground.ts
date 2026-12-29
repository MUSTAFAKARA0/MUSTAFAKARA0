import type { CSSProperties } from 'react';

/**
 * Haritanın altındaki zemin: döşemeler gelene kadar ve hiç gelmezse görünür. Halkalar ve ızgara sitenin ana renginden türer;
 * yol, bina ya da sınır çizilmez ki gerçek harita sanılmasın.
 */
export const MAP_GROUND: CSSProperties = {
  backgroundColor: 'var(--surface-muted)',
  backgroundImage: [
    'repeating-radial-gradient(circle at 50% 50%, transparent 0 43px, color-mix(in oklab, var(--primary) 15%, transparent) 43px 44px)',
    'linear-gradient(color-mix(in oklab, var(--primary) 7%, transparent) 1px, transparent 1px)',
    'linear-gradient(90deg, color-mix(in oklab, var(--primary) 7%, transparent) 1px, transparent 1px)',
  ].join(','),
  backgroundSize: '100% 100%, 22px 22px, 22px 22px',
  backgroundPosition: '0 0, center, center',
};
