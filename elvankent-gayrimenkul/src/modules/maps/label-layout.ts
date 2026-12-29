/** Ekrandaki etiketlerin düğme, bölge adı ve birbirinin altında kalmadan yerleşmesi (saf; tarayıcı bilmez) */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Shift {
  dx: number;
  dy: number;
}

const GAP = 4;
const NONE: Shift = { dx: 0, dy: 0 };
const move = (r: Box, s: Shift): Box => ({ left: r.left + s.dx, top: r.top + s.dy, right: r.right + s.dx, bottom: r.bottom + s.dy });
const hits = (a: Box, b: Box) => a.left < b.right + GAP && b.left < a.right + GAP && a.top < b.bottom + GAP && b.top < a.bottom + GAP;
const inside = (a: Box, f: Box) => a.left >= f.left && a.top >= f.top && a.right <= f.right && a.bottom <= f.bottom;

/**
 * Her etiket için en kısa kaydırma; `maxShift` içinde boş yer yoksa null (çağıran etiketi göstermez, yanlış yere koymaz).
 * Engelsiz etiketler yerinde kalır, ötekiler onların çevresine yerleşir.
 */
export function layoutLabels(labels: readonly { id: string; rect: Box }[], obstacles: readonly Box[], frame: Box, maxShift: number): Map<string, Shift | null> {
  const taken = [...obstacles];
  const out = new Map<string, Shift | null>();
  const free = (r: Box) => inside(r, frame) && !taken.some((o) => hits(r, o));
  const rest = labels.filter((l) => {
    if (!free(l.rect)) return true;
    out.set(l.id, NONE);
    taken.push(l.rect);
    return false;
  });
  for (const { id, rect } of rest) {
    const [w, h] = [rect.right - rect.left, rect.bottom - rect.top];
    const xs = [rect.left, frame.left, frame.right - w, ...taken.flatMap((o) => [o.left - GAP - w, o.right + GAP])];
    const ys = [rect.top, frame.top, frame.bottom - h, ...taken.flatMap((o) => [o.top - GAP - h, o.bottom + GAP])];
    let best: Shift | null = null;
    let distance = maxShift;
    for (const x of xs) {
      for (const y of ys) {
        const shift = { dx: x - rect.left, dy: y - rect.top };
        const d = Math.hypot(shift.dx, shift.dy);
        if (d > distance || (best && d === distance) || !free(move(rect, shift))) continue;
        best = shift;
        distance = d;
      }
    }
    out.set(id, best);
    if (best) taken.push(move(rect, best));
  }
  return out;
}
