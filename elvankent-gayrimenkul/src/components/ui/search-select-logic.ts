/** SearchSelect'in saf kuralları (bileşenden ayrı, sınanabilir). */
import { filterOptions, type SearchOption } from '@/modules/properties/location-search';

/** Uzun listede en çok bu kadar satır çizilir; gerisi için yazmak gerekir */
export const MAX_ROWS = 50;

export interface VisibleOptions<O extends SearchOption> {
  rows: O[];
  /** Ardışık aynı başlıklı satırlar; `start` satırın bütün listedeki sırasıdır */
  sections: { group?: string; start: number; rows: O[] }[];
  total: number;
}

export function visibleOptions<O extends SearchOption>(options: readonly O[], query: string): VisibleOptions<O> {
  const found = filterOptions(options, query);
  const rows = found.slice(0, MAX_ROWS);
  const sections: VisibleOptions<O>['sections'] = [];
  rows.forEach((row, i) => {
    const last = sections.at(-1);
    if (last && last.group === row.group) last.rows.push(row);
    else sections.push({ group: row.group, start: i, rows: [row] });
  });
  return { rows, sections, total: found.length };
}

/** Ok tuşlarıyla gezinme: uçlarda başa / sona döner; seçili satır yoksa (-1) ilk ya da son satırdan başlar */
export function moveActive(active: number, step: 1 | -1, count: number): number {
  if (!count) return -1;
  if (active < 0) return step === 1 ? 0 : count - 1;
  return (active + step + count) % count;
}
