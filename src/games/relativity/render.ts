// Canvas drawing for Antidote Run. Drawing only: everything is in map units (1000 × 1000).
import type { Level } from './levels';
import { P_ROCKS, WORLD, beta, gamma, starAt, type Flight, type Point, type Sample } from './physics';
import { STAR_GAP, TRAY_TOP } from './place';

const TAU = Math.PI * 2;
const FONT = "'Inter Variable', system-ui, sans-serif";
const GOLD = '#ffd25e';
const BLUE = '#5fd0ff';
const GREEN = '#6fe3a1';
const RED = '#ff7a5c';

export interface View {
  /** CSS pixels per map unit. */
  k: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
  dpr: number;
}
export function fitView(w: number, h: number, dpr: number): View {
  const k = Math.min(w, h) / WORLD;
  return { k, ox: (w - WORLD * k) / 2, oy: (h - WORLD * k) / 2, w, h, dpr };
}

export interface Ring extends Point {
  /** On the map, not in the tray. */
  on: boolean;
}
export type Phase = 'plan' | 'flight' | 'done';
export interface Scene {
  level: Level;
  rings: Ring[];
  selected: number;
  dragging: boolean;
  phase: Phase;
  /** The whole route as planned, with no limits. */
  plan: Flight;
  /** The flight under way (or just finished). */
  flight: Flight | null;
  /** Where the ship is now. */
  ship: Sample;
  heading: number;
  /** The last flight, while planning the next one: its trail and what it missed. */
  last: Flight | null;
  /** Cure forecast upgrade: this plan flown with its limits. */
  forecast: Flight | null;
  /** Star tracker upgrade. */
  tracker: boolean;
  /** Boosts just made, with their age in seconds. */
  flashes: { x: number; y: number; age: number }[];
  /** Level 1: a hand shows dragging a ring onto the route. */
  hand: boolean;
  time: number;
  reducedMotion: boolean;
}

/** Home of ring i in the tray. */
export const trayHome = (i: number, n: number): Point => ({ x: WORLD / 2 + (i - (n - 1) / 2) * 130, y: 942 });

const END_LABEL: Record<Flight['outcome'], string> = {
  delivered: '',
  spoiled: 'cure spoiled here',
  late: 'colony out of time',
  crashed: 'too fast: crashed here',
};

/** Grey at launch speed, then green to gold as time on board slows. */
export function speedColour(p: number): string {
  const k = Math.min(1, (gamma(p) - 1.25) / 4);
  return k < 0.02 ? '#93a0d8' : `hsl(${Math.round(192 - k * 140)} 95% 70%)`;
}
/** Green dots along a trail: one per `every` years on the ship's clock. */
export function drips(f: Flight, every: number, upto = Infinity): Point[] {
  const out: Point[] = [];
  for (const s of f.samples) {
    if (s.tau > upto) break;
    if (s.tau >= (out.length + 1) * every) out.push({ x: s.x, y: s.y + 20 });
  }
  return out;
}

const BACKDROP = (() => {
  let seed = 20261231;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  return Array.from({ length: 110 }, () => ({ x: rnd() * WORLD, y: rnd() * WORLD, r: 0.6 + rnd() * 1.8, a: 0.15 + rnd() * 0.5 }));
})();

type Box = [number, number, number, number];
export type LabelSpec = { text: string; x: number; y: number; px: number; colour: string; gap: number };
/** The clearest spot for a label around its point: above, below, right, left, then the corners. */
export function placeLabel(l: LabelSpec, taken: Box[]): Box {
  const w = l.text.length * l.px * 0.54;
  const h = l.px * 1.15;
  const spots: [number, number][] = [
    [0, -l.gap], [0, l.gap], [l.gap + w / 2 - 8, 0], [-l.gap - w / 2 + 8, 0], [w * 0.45, -l.gap], [-w * 0.45, -l.gap],
    [w * 0.45, l.gap], [-w * 0.45, l.gap], [0, -l.gap - h], [0, l.gap + h],
  ];
  let best: Box = [0, 0, 0, 0];
  let bestCost = Infinity;
  for (const [dx, dy] of spots) {
    const x = Math.min(WORLD - 10 - w / 2, Math.max(10 + w / 2, l.x + dx));
    const y = Math.min(TRAY_TOP - 15, Math.max(h / 2 + 6, l.y + dy));
    const b: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    let cost = Math.hypot(x - l.x - dx, y - l.y - dy) * 4;
    for (const t of taken) cost += Math.max(0, Math.min(b[2], t[2]) - Math.max(b[0], t[0])) * Math.max(0, Math.min(b[3], t[3]) - Math.max(b[1], t[1]));
    if (cost < bestCost - 1) [bestCost, best] = [cost, b];
  }
  return best;
}

export function drawScene(g: CanvasRenderingContext2D, v: View, s: Scene): void {
  const { level } = s;
  const font = v.k < 0.5 ? 34 : 23;
  const planning = s.phase === 'plan';
  const taken: Box[] = [];
  const labels: LabelSpec[] = [];
  const block = (x: number, y: number, w: number, h: number) => taken.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
  const disc = (x: number, y: number, r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  const circle = (x: number, y: number, r: number, colour: string, width: number, dash: number[] = []) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
    g.setLineDash([]);
  };
  const line = (a: Point, b: Point) => {
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  };
  const glow = (x: number, y: number, r: number, colour: string) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `${colour}88`);
    f.addColorStop(1, `${colour}00`);
    disc(x, y, r, f);
  };
  const write = (text: string, x: number, y: number, px: number, colour: string) => {
    g.font = `700 ${px}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 6;
    g.strokeStyle = '#0d1433cc';
    g.strokeText(text, x, y);
    g.fillStyle = colour;
    g.fillText(text, x, y);
  };
  const star = (p: Point, caught: boolean, lit: boolean) => {
    if (lit) {
      glow(p.x, p.y, 58, GOLD);
      circle(p.x, p.y, 32, GOLD, 4);
    } else if (!caught) glow(p.x, p.y, 34, GOLD);
    g.fillStyle = caught ? '#ffd25e44' : GOLD;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 9 : 20;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      g.lineTo(p.x + r * Math.cos(a), p.y + r * Math.sin(a));
    }
    g.closePath();
    g.fill();
  };
  const planet = (p: Point, land: string, sea: string, name: string) => {
    glow(p.x, p.y, 80, sea);
    disc(p.x, p.y, 36, sea);
    g.save();
    g.beginPath();
    g.arc(p.x, p.y, 36, 0, TAU);
    g.clip();
    disc(p.x - 12, p.y - 12, 11, land);
    disc(p.x + 13, p.y + 8, 14, land);
    disc(p.x - 14, p.y + 20, 8, land);
    g.fillStyle = '#0004';
    g.beginPath();
    g.arc(p.x, p.y, 40, 0, TAU);
    g.arc(p.x - 12, p.y - 10, 40, 0, TAU, true);
    g.fill('evenodd');
    g.restore();
    const half = name.length * font * 0.29;
    const x = Math.min(WORLD - half, Math.max(half + 12, p.x));
    const y = p.y + (font > 30 ? 66 : 58);
    block(x, y, half * 1.9, font * 1.2);
    write(name, x, y, font, '#fff');
  };
  /** Half of a ring's hoop, so the ship flies through it: the back half is drawn first. */
  const hoop = (p: Point, angle: number, front: boolean, bright: boolean) => {
    if (!front) glow(p.x, p.y, 60, BLUE);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(angle);
    g.lineWidth = 9;
    g.strokeStyle = bright ? BLUE : '#5fd0ffcc';
    g.beginPath();
    g.ellipse(0, 0, 14, 40, 0, front ? Math.PI / 2 : -Math.PI / 2, front ? Math.PI * 1.5 : Math.PI / 2);
    g.stroke();
    g.restore();
  };
  const trail = (f: Flight, upto: number, alpha: number) => {
    g.globalAlpha = alpha;
    for (const d of drips(f, level.distance > 20 ? 0.5 : 0.25, upto)) disc(d.x, d.y, 6.5, GREEN);
    g.globalAlpha = 1;
  };
  const ending = (f: Flight, text: string) => {
    if (!text) return;
    const e = f.samples[f.samples.length - 1];
    g.strokeStyle = RED;
    g.lineWidth = 9;
    line({ x: e.x - 16, y: e.y - 16 }, { x: e.x + 16, y: e.y + 16 });
    line({ x: e.x + 16, y: e.y - 16 }, { x: e.x - 16, y: e.y + 16 });
    block(e.x, e.y, 44, 44);
    labels.push({ text, x: e.x, y: e.y, px: font, colour: '#ffb09c', gap: 50 });
  };

  g.setTransform(v.dpr * v.k, 0, 0, v.dpr * v.k, v.dpr * v.ox, v.dpr * v.oy);
  g.clearRect(-v.ox / v.k, -v.oy / v.k, v.w / v.k, v.h / v.k);
  g.lineCap = 'round';
  const sky = g.createLinearGradient(0, 0, 0, WORLD);
  sky.addColorStop(0, '#1c2e6e');
  sky.addColorStop(1, '#0d1433');
  g.fillStyle = sky;
  g.fillRect(0, 0, WORLD, WORLD);
  for (const b of BACKDROP) disc(b.x, b.y, b.r, `rgb(255 255 255 / ${b.a})`);

  // What labels must keep clear of.
  for (const o of [level.earth, level.colony]) block(o.x, o.y, 76, 76);
  block(s.ship.x, s.ship.y - 26, 80, 80);
  for (const q of level.stars) {
    const p = starAt(q, s.ship.t);
    block(p.x, p.y, 56, 56);
  }
  const placed = s.rings.filter((r) => r.on);
  for (const r of placed) block(r.x, r.y, 56, 70);

  // Dust and asteroids.
  for (const d of level.dust) {
    for (let i = 0; i < 7; i++) disc(d.x + Math.cos(i * 0.9 + d.x) * d.r * 0.36, d.y + Math.sin(i * 0.9 + d.x) * d.r * 0.36, d.r * 0.64, '#b58a6a2e');
    disc(d.x, d.y, d.r * 0.55, '#d8a87c26');
    write('dust', d.x, d.y, font, '#ffe2c4');
  }
  const drift = s.reducedMotion ? 0 : s.time / 60;
  for (const d of level.rocks) {
    disc(d.x, d.y, d.r, '#ff7a5c14');
    circle(d.x, d.y, d.r, '#ff9c8066', 3, [10, 12]);
    for (let i = 0; i < 26; i++) {
      const q = Math.sqrt((i + 0.5) / 26) * (d.r - 14);
      const x = d.x + q * Math.cos(i * 2.4 + drift);
      const y = d.y + q * Math.sin(i * 2.4 + drift);
      const z = 6 + ((i * 7) % 9);
      disc(x, y, z, '#8f86a8');
      disc(x - z * 0.25, y - z * 0.25, z * 0.6, '#b3abc9');
    }
  }

  // The route: dashes that change colour with speed, red where it is too fast for the asteroids.
  const route = s.plan.samples;
  const inRocks = (p: Point) => level.rocks.some((d) => Math.hypot(p.x - d.x, p.y - d.y) < d.r);
  g.globalAlpha = planning ? 0.95 : 0.4;
  for (let i = 0; i + 5 < route.length; i += 9) {
    const b = route[i + 5];
    const hot = b.p > P_ROCKS && inRocks(b);
    g.strokeStyle = hot ? '#ff5c4d' : speedColour(b.p);
    g.lineWidth = hot ? 9 : b.p > 1 ? 6 : 4;
    line(route[i], b);
  }
  g.globalAlpha = 1;

  planet(level.earth, '#4fc98a', '#3b8ee0', 'Earth');
  planet(level.colony, '#f5a96b', '#e0793f', level.star);

  // Stars. While planning, a fixed star the route goes through is ringed; a moving one is not (you must time it).
  level.stars.forEach((q, i) => {
    const at = s.phase === 'plan' ? null : (s.flight?.caught[i] ?? null);
    const got = at !== null && at <= s.ship.t;
    const p = starAt(q, got ? at : s.ship.t);
    if (q.T) {
      circle(q.x, q.y, q.r!, '#ffd25e88', 3, [4, 12]);
      if (!got) {
        // an arrowhead just ahead of the star shows which way it goes
        const a = q.ph! + (TAU * s.ship.t) / q.T + Math.min(0.62, 46 / q.r!);
        const tip = { x: q.x + q.r! * Math.cos(a), y: q.y + q.r! * Math.sin(a) };
        g.strokeStyle = GOLD;
        g.lineWidth = 5;
        for (const side of [-0.6, 0.6]) line(tip, { x: tip.x - 13 * Math.cos(a + Math.PI / 2 + side), y: tip.y - 13 * Math.sin(a + Math.PI / 2 + side) });
      }
    }
    star(p, got, planning && !q.T && s.plan.caught[i] !== null);
    if (planning && s.dragging && !q.T) circle(q.x, q.y, STAR_GAP, '#ffffff55', 2, [3, 10]);
    if (!planning || !q.T) return;
    // Where the moving star will be (Star tracker), or was on the last flight, as the ship passes closest to it.
    const from = s.tracker ? s.plan : s.last;
    if (!from || (!s.tracker && from.caught[i] !== null) || from.passes[i].d > 260) return;
    const n = from.passes[i];
    g.strokeStyle = GOLD;
    g.lineWidth = 3;
    g.setLineDash([6, 8]);
    line({ x: n.sx, y: n.sy }, n);
    g.setLineDash([]);
    disc(n.sx, n.sy, 8, '#fff');
    g.globalAlpha = 0.6;
    star(n, false, s.tracker && from.caught[i] !== null);
    g.globalAlpha = 1;
    block(n.x, n.y, 40, 40);
    labels.push({ text: s.tracker ? 'star will be here' : 'star was here', x: n.x, y: n.y, px: font * 0.85, colour: '#ffe7a3', gap: 44 });
  });

  // Trails: this flight's, the forecast, or the last flight's.
  if (!planning && s.flight) trail(s.flight, s.ship.tau, 0.95);
  else if (s.forecast) {
    trail(s.forecast, Infinity, 0.75);
    ending(s.forecast, { delivered: '', spoiled: 'cure would spoil here', late: 'colony out of time by here', crashed: '' }[s.forecast.outcome]);
  } else if (s.last) {
    trail(s.last, Infinity, s.last.outcome === 'delivered' ? 0.35 : 0.55);
    ending(s.last, END_LABEL[s.last.outcome]);
  }

  if (planning) {
    g.fillStyle = '#ffffff12';
    g.beginPath();
    g.roundRect(20, TRAY_TOP + 8, WORLD - 40, WORLD - TRAY_TOP - 18, 24);
    g.fill();
    if (s.rings.every((r) => r.on)) write('drag a ring back here to remove it', WORLD / 2, 942, font * 0.85, '#c8c2f0');
  }
  const angleOf = (r: Point): number => {
    const i = s.plan.route.findIndex((q) => q.x === r.x && q.y === r.y);
    if (i < 1 || i > s.plan.route.length - 2) return 0;
    const [a, b] = [s.plan.route[i - 1], s.plan.route[i + 1]];
    const [u, w] = [Math.hypot(r.x - a.x, r.y - a.y) || 1, Math.hypot(b.x - r.x, b.y - r.y) || 1];
    return Math.atan2((r.y - a.y) / u + (b.y - r.y) / w, (r.x - a.x) / u + (b.x - r.x) / w);
  };
  const shown = planning ? s.rings : placed;
  for (const r of shown) hoop(r, angleOf(r), false, r.on);

  // The ship, with the cure riding above it.
  const { x, y } = s.ship;
  glow(x, y, 60, '#ffffff');
  g.save();
  g.translate(x, y);
  g.rotate(s.heading);
  g.fillStyle = '#ff7a3d';
  g.beginPath();
  g.moveTo(-20, -9);
  g.lineTo(-44 - (s.reducedMotion ? 0 : 4 * Math.sin(s.time * 25)), 0);
  g.lineTo(-20, 9);
  g.fill();
  g.fillStyle = '#e8f6ff';
  g.beginPath();
  g.moveTo(-22, -13);
  g.lineTo(8, -13);
  g.quadraticCurveTo(32, 0, 8, 13);
  g.lineTo(-22, 13);
  g.closePath();
  g.fill();
  g.restore();
  const left = Math.max(0, 1 - s.ship.tau / level.cure);
  g.fillStyle = '#0d1433';
  g.beginPath();
  g.roundRect(x - 41, y - 56, 82, 24, 12);
  g.fill();
  if (left > 0) {
    g.fillStyle = left < 0.25 ? RED : GREEN;
    g.beginPath();
    g.roundRect(x - 37, y - 52, Math.max(4, 74 * left), 16, 8);
    g.fill();
  }

  for (const r of shown) hoop(r, angleOf(r), true, r.on);
  if (planning) {
    const sel = s.rings[s.selected];
    if (sel?.on) circle(sel.x, sel.y, 52, '#ffffffaa', 3, [8, 8]);
    for (const b of s.plan.boosts) labels.push({ text: `${Math.round(beta(b.p) * 100)}% of light`, x: b.x, y: b.y, px: font * 0.9, colour: '#bfeaff', gap: 60 });
  }
  for (const d of level.rocks) labels.push({ text: 'max 90% of light', x: d.x, y: d.y, px: font * 0.9, colour: '#ffb09c', gap: d.r + 22 });
  for (const l of labels) {
    const b = placeLabel(l, taken);
    taken.push(b);
    write(l.text, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, l.px, l.colour);
  }

  for (const f of s.flashes) {
    const k = f.age / 0.9;
    g.globalAlpha = Math.max(0, 1 - k);
    if (!s.reducedMotion) circle(f.x, f.y, 30 + 110 * k, '#bfeaff', 8 * (1 - k) + 1);
    write('Boost!', f.x, f.y - 70 - (s.reducedMotion ? 0 : 30 * k), font * 1.2, '#fff');
    g.globalAlpha = 1;
  }

  if (s.hand) {
    const c = s.reducedMotion ? 0.8 : (s.time / 1.9) % 1;
    const e = Math.min(1, c / 0.75);
    const m = e * e * (3 - 2 * e);
    const home = trayHome(0, level.rings);
    const to = level.solution[0];
    const p = { x: home.x + (to.x - home.x) * m, y: home.y + (to.y - home.y) * m };
    g.globalAlpha = c > 0.88 ? (1 - c) / 0.12 : 1;
    hoop(p, 0, false, true);
    hoop(p, 0, true, true);
    disc(p.x + 10, p.y + 34, 17, '#fff');
    g.globalAlpha = 1;
  }
}
