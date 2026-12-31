import { describe, expect, it } from 'vitest';
import { LEVELS } from './levels';
import { dist, fly, starsCaught, type Point } from './physics';
import { RING_GAP, STAR_GAP, TRAY_TOP, fits, nearestFree, settle } from './place';

const legal = (i: number, rings: Point[]) => rings.every((r, k) => fits(r, LEVELS[i], rings.filter((_, j) => j !== k)));

it('nine levels, ids 01 to 09', () => {
  expect(LEVELS.map((l) => l.id)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09']);
});

describe.each(LEVELS.map((l, i) => [`${l.id} ${l.title}`, i] as const))('level %s', (_n, i) => {
  const l = LEVELS[i];

  it('is well formed', () => {
    expect(l.stars).toHaveLength(3);
    expect(l.solution).toHaveLength(l.rings);
    for (const p of [l.earth, l.colony, ...l.stars]) {
      expect(p.x).toBeGreaterThan(60);
      expect(p.x).toBeLessThan(940);
      expect(p.y).toBeGreaterThan(60);
      expect(p.y).toBeLessThan(TRAY_TOP - 60);
    }
    // Moving stars go slower than light on this level's scale.
    const ly = l.distance / dist(l.earth, l.colony);
    for (const s of l.stars) if (s.T) expect((2 * Math.PI * s.r! * ly) / s.T).toBeLessThan(0.7);
  });

  it('the solution delivers with all 3 stars, and small slips still do', () => {
    expect(legal(i, l.solution)).toBe(true);
    const wins = (rings: Point[]) => {
      const f = fly(l, rings);
      return f.outcome === 'delivered' && starsCaught(f) === 3;
    };
    expect(wins(l.solution)).toBe(true);
    let ok = 0;
    for (let a = 0; a < 24; a++) {
      const slip = l.solution.map((r, k) => ({ x: r.x + 8 * Math.cos(a * (k + 1)), y: r.y + 8 * Math.sin(a * (k + 1)) }));
      if (wins(slip)) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(16);
  });

  it('cannot be delivered without rings', () => {
    expect(fly(l, []).outcome).not.toBe('delivered');
  });

  // Level 1 is the lesson and level 2 has one ring: from level 3 on, rings put beside stars or Earth must almost never be enough.
  it.runIf(i >= 2)('the lazy recipe (rings beside stars or Earth) wins at most 2% of the time it reaches every star', () => {
    const pts: Point[] = [];
    const around = (o: Point, r: number) => {
      for (let k = 0; k < 9; k++) pts.push({ x: o.x + r * Math.cos((k * 2 * Math.PI) / 9), y: o.y + r * Math.sin((k * 2 * Math.PI) / 9) });
    };
    for (const s of l.stars) around(s, s.T ? s.r! : STAR_GAP + 2);
    around(l.earth, RING_GAP + 2);
    let reached = 0;
    let wins = 0;
    const pick = (from: number, rings: Point[]): void => {
      if (rings.length === l.rings) {
        if (!legal(i, rings)) return;
        const f = fly(l, rings);
        if (starsCaught(fly({ ...l, cure: Infinity, due: undefined, rocks: [] }, rings)) === 3) reached++;
        if (f.outcome === 'delivered' && starsCaught(f) === 3) wins++;
        return;
      }
      for (let k = from; k < pts.length; k++) pick(k + 1, [...rings, pts[k]]);
    };
    pick(0, []);
    expect(wins).toBeLessThanOrEqual(reached * 0.02);
  }, 30_000);
});

describe('placing rings', () => {
  const l = LEVELS[3];
  it('a ring dropped on a star is pushed off it', () => {
    const p = settle(l.stars[0], l, [])!;
    expect(dist(p, l.stars[0])).toBeGreaterThanOrEqual(STAR_GAP - 1e-6);
    expect(dist(p, l.stars[0])).toBeLessThan(STAR_GAP + 1);
  });
  it('rings keep apart from Earth and from each other', () => {
    const a = settle(l.earth, l, [])!;
    expect(dist(a, l.earth)).toBeCloseTo(RING_GAP, 3);
    const b = settle(a, l, [a]);
    if (b) expect(dist(a, b)).toBeGreaterThanOrEqual(RING_GAP - 1e-6);
  });
  it('moving stars do not push rings away', () => {
    const m = LEVELS[5];
    const s = m.stars.find((q) => q.T)!;
    expect(settle({ x: s.x, y: s.y }, m, [])).toEqual({ x: s.x, y: s.y });
  });
  it('every level has a free spot for a keyboard ring', () => {
    for (const lv of LEVELS) expect(nearestFree(lv, [])).not.toBeNull();
  });
});
