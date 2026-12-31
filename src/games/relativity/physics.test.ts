import { expect, test } from 'vitest';
import { P_LAUNCH, beta, boost, fly, gamma, routeOf, starAt, starsCaught, type Course } from './physics';

/** 10 light-years, 100 map units each. */
const base: Course = { earth: { x: 0, y: 500 }, colony: { x: 1000, y: 500 }, distance: 10, cure: 100, dust: [], rocks: [], stars: [] };

test('rings add 0.6 c by velocity addition: 60%, 88%, 97%, 99% of light', () => {
  const p1 = boost(P_LAUNCH);
  const p2 = boost(p1);
  const p3 = boost(p2);
  expect([P_LAUNCH, p1, p2, p3].map((p) => +beta(p).toFixed(3))).toEqual([0.6, 0.882, 0.969, 0.992]);
  expect(beta(p1)).toBeCloseTo((0.6 + 0.6) / (1 + 0.36), 12);
  expect(gamma(P_LAUNCH)).toBeCloseTo(1.25, 12);
});

test('at steady speed: Earth time is distance / speed, ship time is γ times less', () => {
  const f = fly(base, []);
  expect(f.outcome).toBe('delivered');
  expect(f.t).toBeCloseTo(10 / 0.6, 9);
  expect(f.tau).toBeCloseTo(10 / 0.6 / 1.25, 9);
  expect(f.t ** 2 - f.tau ** 2).toBeCloseTo(100, 6); // the interval: t² − τ² = distance²
});

test('a ring halfway: each half at its own speed', () => {
  const f = fly(base, [{ x: 500, y: 500 }]);
  expect(f.tau).toBeCloseTo(5 / P_LAUNCH + 5 / boost(P_LAUNCH), 9);
  expect(f.boosts).toHaveLength(1);
});

test('nothing beats light: Earth always waits longer than the route in light-years', () => {
  const f = fly(base, [{ x: 100, y: 500 }, { x: 200, y: 500 }, { x: 300, y: 500 }]);
  expect(f.t).toBeGreaterThan(10);
  expect(f.tau).toBeLessThan(5);
});

test('dust brings the ship back down to launch speed, never below', () => {
  const f = fly({ ...base, dust: [{ x: 600, y: 500, r: 300 }] }, [{ x: 200, y: 500 }]);
  expect(Math.max(...f.samples.map((s) => s.p))).toBeCloseTo(boost(P_LAUNCH), 9);
  expect(f.samples.at(-1)!.p).toBeCloseTo(P_LAUNCH, 9);
});

test('asteroids: fine after one ring, a crash after two', () => {
  const c = { ...base, rocks: [{ x: 700, y: 500, r: 80 }] };
  expect(fly(c, [{ x: 200, y: 500 }]).outcome).toBe('delivered');
  const f = fly(c, [{ x: 200, y: 500 }, { x: 400, y: 500 }]);
  expect(f.outcome).toBe('crashed');
  expect(f.samples.at(-1)!.x).toBeGreaterThan(619);
  expect(f.samples.at(-1)!.x).toBeLessThan(625);
});

test('the cure spoils by ship time, the colony runs out by Earth time', () => {
  const s = fly({ ...base, cure: 5 }, []);
  expect(s.outcome).toBe('spoiled');
  expect(s.shortBy).toBeCloseTo(10 - 5 * P_LAUNCH, 1);
  const l = fly({ ...base, due: 10 }, []);
  expect(l.outcome).toBe('late');
  expect(l.shortBy).toBeCloseTo(10 - 10 * 0.6, 1);
});

test('the shortest order of rings is flown, whatever order they were placed in', () => {
  const [a, b] = [{ x: 300, y: 500 }, { x: 700, y: 500 }];
  expect(routeOf(base, [b, a])).toEqual([base.earth, a, b, base.colony]);
});

test('a moving star is caught only when the ship is there at the right Earth time', () => {
  const T = 40;
  const at = (ph: number) => ({ ...base, stars: [{ x: 500, y: 400, r: 100, T, ph }] });
  // The ship passes (500, 500), the bottom of the circle, in year 5 / 0.6.
  const good = Math.PI / 2 - (2 * Math.PI * (5 / 0.6)) / T;
  expect(starsCaught(fly(at(good), []))).toBe(1);
  const miss = fly(at(good + Math.PI), []);
  expect(starsCaught(miss)).toBe(0);
  const pass = miss.passes[0];
  const where = starAt(at(good + Math.PI).stars[0], pass.t);
  expect([pass.x, pass.y]).toEqual([where.x, where.y]);
});
