// Where a ring may sit. Pure.
import type { Level } from './levels';
import { dist, type Point } from './physics';

/** Distance kept from Earth, the colony and other rings. */
export const RING_GAP = 95;
/** Distance kept from a fixed star, so the flight has to be lined up through it. */
export const STAR_GAP = 110;
/** The ring tray fills the map below this line. */
export const TRAY_TOP = 885;
const EPS = 1e-6;

const keepOuts = (level: Level, others: Point[]): [Point, number][] => [
  ...[level.earth, level.colony, ...others].map((o): [Point, number] => [o, RING_GAP]),
  ...level.stars.filter((s) => !s.T).map((s): [Point, number] => [s, STAR_GAP]),
];

export function fits(p: Point, level: Level, others: Point[]): boolean {
  return p.x >= 45 && p.x <= 955 && p.y >= 50 && p.y < TRAY_TOP && keepOuts(level, others).every(([o, gap]) => dist(p, o) >= gap - EPS);
}

/** The spot next to `p` after everything in the way has pushed the ring off, or null if it is boxed in. */
export function settle(p: Point, level: Level, others: Point[]): Point | null {
  let x = Math.min(955, Math.max(45, p.x));
  let y = Math.min(TRAY_TOP - 1, Math.max(50, p.y));
  for (let k = 0; k < 6; k++) {
    for (const [o, gap] of keepOuts(level, others)) {
      const d = Math.hypot(x - o.x, y - o.y);
      if (d >= gap) continue;
      const [ux, uy] = d < 1 ? [0, -1] : [(x - o.x) / d, (y - o.y) / d];
      x = Math.min(955, Math.max(45, o.x + ux * gap));
      y = Math.min(TRAY_TOP - 1, Math.max(50, o.y + uy * gap));
    }
  }
  return fits({ x, y }, level, others) ? { x, y } : null;
}

/** The free spot on a 10-unit grid closest to the middle of the trip: where the keyboard puts a new ring. */
export function nearestFree(level: Level, others: Point[]): Point | null {
  const mid = { x: (level.earth.x + level.colony.x) / 2, y: (level.earth.y + level.colony.y) / 2 };
  let best: Point | null = null;
  for (let x = 50; x <= 950; x += 10) {
    for (let y = 50; y < TRAY_TOP; y += 10) {
      const p = { x, y };
      if ((!best || dist(p, mid) < dist(best, mid)) && fits(p, level, others)) best = p;
    }
  }
  return best;
}
