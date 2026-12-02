export type Slot = "start" | "center" | "end";

export type SnapResult = {
  x: number;
  y: number;
  /** ligne verticale, fraction du bouton */
  verticalLine: number | null;
  /** ligne horizontale, fraction du bouton */
  horizontalLine: number | null;
};

/** L'icône peut dépasser du cadre (l'export rogne). */
export const MAX_SCALE = 4;

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(0.12, scale));
}

/** Le centre est libre tant qu'un bout de l'icône reste visible. */
export function clampCenter(x: number, y: number, scale: number): { x: number; y: number } {
  const lo = 0.05 - scale / 2;
  const hi = 0.95 + scale / 2;
  return {
    x: Math.min(hi, Math.max(lo, x)),
    y: Math.min(hi, Math.max(lo, y)),
  };
}

export function place(scale: number, margin: number, horizontal: Slot, vertical: Slot): { x: number; y: number } {
  return clampCenter(axis(scale, margin, horizontal), axis(scale, margin, vertical), scale);
}

function axis(scale: number, margin: number, slot: Slot): number {
  const half = scale / 2;
  if (slot === "center") return 0.5;
  if (slot === "start") return margin + half;
  return 1 - margin - half;
}

type Target = { center: number; line: number };

export function snapCenter(x: number, y: number, scale: number, margin: number, stagePx: number): SnapResult {
  const threshold = 8 / Math.max(1, stagePx);
  const list = targets(scale, margin);
  const sx = closest(x, list, threshold);
  const sy = closest(y, list, threshold);
  return {
    x: sx ? sx.center : x,
    y: sy ? sy.center : y,
    verticalLine: sx ? sx.line : null,
    horizontalLine: sy ? sy.line : null,
  };
}

function targets(scale: number, margin: number): Target[] {
  const half = scale / 2;
  const raw: Target[] = [
    { center: half, line: 0 },
    { center: margin + half, line: margin },
    { center: 0.5, line: 0.5 },
    { center: 1 - margin - half, line: 1 - margin },
    { center: 1 - half, line: 1 },
  ];
  const uniq: Target[] = [];
  for (const target of raw) {
    if (uniq.some((item) => Math.abs(item.center - target.center) < 1e-4)) continue;
    uniq.push(target);
  }
  return uniq;
}

function closest(value: number, list: Target[], threshold: number): Target | null {
  let best: Target | null = null;
  let bestDist = threshold;
  for (const target of list) {
    const dist = Math.abs(value - target.center);
    if (dist <= bestDist) {
      best = target;
      bestDist = dist;
    }
  }
  return best;
}
