// Flight physics for Antidote Run. Pure. c = 1; years and light-years; the map is 1000 × 1000 units.
// Speed is kept as p = γβ, so ship time per light-year is exactly 1/p.
export interface Point {
  x: number;
  y: number;
}
export interface Disc extends Point {
  r: number;
}
/** A star to fly through. With T it moves: it circles (x, y) at radius r once every T Earth-years, from angle ph. */
export interface Star extends Point {
  r?: number;
  T?: number;
  ph?: number;
}
/** What a flight needs to know about a level. */
export interface Course {
  earth: Point;
  colony: Point;
  /** Earth to the colony in light-years; sets the map's scale. */
  distance: number;
  /** How long the cure lasts, in ship-years. */
  cure: number;
  /** How long the colony can wait, in Earth-years. */
  due?: number;
  dust: Disc[];
  rocks: Disc[];
  stars: Star[];
}
export interface Sample extends Point {
  /** Earth's clock and the ship's clock, in years. */
  t: number;
  tau: number;
  p: number;
}
export type Outcome = 'delivered' | 'spoiled' | 'late' | 'crashed';
/** A flight's closest pass to a star: where the ship (sx, sy) and the star (x, y) were. */
export interface Pass extends Point {
  d: number;
  sx: number;
  sy: number;
  t: number;
}
export interface Flight {
  /** Earth, the rings in the order flown, the colony. */
  route: Point[];
  samples: Sample[];
  /** Earth-year each star was caught, or null. */
  caught: (number | null)[];
  passes: Pass[];
  boosts: (Point & { t: number; p: number })[];
  outcome: Outcome;
  /** Years on each clock at the end. */
  t: number;
  tau: number;
  /** Straight-line light-years left to the colony. */
  shortBy: number;
}

export const WORLD = 1000;
/** Launch speed 0.6 c: p = 0.75. */
export const P_LAUNCH = 0.75;
/** One ring adds 0.6 c by velocity addition: rapidity ln 2. */
export const KICK = Math.LN2;
/** Asteroids are safe up to about 0.9 c. */
export const P_ROCKS = 2.2;
/** Map units of dust that cut p by a factor e. */
export const DUST_LENGTH = 90;
export const STAR_REACH = 36;
const STEP = 2;

export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const gamma = (p: number): number => Math.hypot(1, p);
export const beta = (p: number): number => p / gamma(p);
export const boost = (p: number): number => Math.sinh(Math.asinh(p) + KICK);

/** Where a star is in Earth-year t. */
export function starAt(s: Star, t: number): Point {
  if (!s.T) return { x: s.x, y: s.y };
  const a = (s.ph ?? 0) + (2 * Math.PI * t) / s.T;
  return { x: s.x + (s.r ?? 0) * Math.cos(a), y: s.y + (s.r ?? 0) * Math.sin(a) };
}

function orders<T>(a: T[]): T[][] {
  if (a.length < 2) return [a];
  return a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** The ship visits the rings in the order that makes the shortest route. */
export function routeOf(c: Course, rings: Point[]): Point[] {
  let best: Point[] = [];
  let bestLen = Infinity;
  for (const o of orders(rings)) {
    const pts = [c.earth, ...o, c.colony];
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
    if (len < bestLen - 1e-9) [bestLen, best] = [len, pts];
  }
  return best;
}

/** The same course with nothing to stop the ship: the whole route, for planning. */
export const unlimited = (c: Course): Course => ({ ...c, cure: Infinity, due: undefined, rocks: [] });

export function fly(c: Course, rings: Point[]): Flight {
  const route = routeOf(c, rings);
  const ly = c.distance / dist(c.earth, c.colony); // light-years per map unit
  let p = P_LAUNCH;
  let t = 0;
  let tau = 0;
  const samples: Sample[] = [{ x: c.earth.x, y: c.earth.y, t, tau, p }];
  const caught: (number | null)[] = c.stars.map(() => null);
  const passes: Pass[] = c.stars.map(() => ({ d: Infinity, x: 0, y: 0, sx: 0, sy: 0, t: 0 }));
  const boosts: Flight['boosts'] = [];
  let outcome: Outcome = 'delivered';
  const within = (x: number, y: number) => (d: Disc) => Math.hypot(x - d.x, y - d.y) < d.r;
  trip: for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / STEP));
    const ds = dist(a, b) / n;
    for (let k = 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n;
      const y = a.y + ((b.y - a.y) * k) / n;
      if (c.dust.some(within(x, y))) p = Math.max(P_LAUNCH, p * Math.exp(-ds / DUST_LENGTH));
      t += (ds * ly) / beta(p);
      tau += (ds * ly) / p;
      samples.push({ x, y, t, tau, p });
      c.stars.forEach((s, j) => {
        const q = starAt(s, t);
        const d = Math.hypot(x - q.x, y - q.y);
        if (d < passes[j].d) passes[j] = { d, x: q.x, y: q.y, sx: x, sy: y, t };
        if (caught[j] === null && d < STAR_REACH) caught[j] = t;
      });
      if (p > P_ROCKS && c.rocks.some(within(x, y))) outcome = 'crashed';
      else if (tau > c.cure) outcome = 'spoiled';
      else if (t > (c.due ?? Infinity)) outcome = 'late';
      if (outcome !== 'delivered') break trip;
    }
    if (i < route.length - 1) {
      p = boost(p);
      boosts.push({ x: b.x, y: b.y, t, p });
    }
  }
  const end = samples[samples.length - 1];
  return { route, samples, caught, passes, boosts, outcome, t, tau, shortBy: outcome === 'delivered' ? 0 : dist(end, c.colony) * ly };
}

export const starsCaught = (f: Flight): number => f.caught.filter((t) => t !== null).length;
