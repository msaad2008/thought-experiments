import { expect, test } from 'vitest';
import { LEVELS } from './levels';
import { P_LAUNCH, boost, fly, unlimited } from './physics';
import { drawScene, drips, fitView, placeLabel, speedColour, trayHome, type Scene } from './render';

/** A context that accepts every call and records the text drawn. */
function fakeContext() {
  const words: string[] = [];
  const gradient = { addColorStop() {} };
  const g = new Proxy({} as Record<string, unknown>, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === 'fillText') return (s: string) => words.push(s);
      if (k.startsWith('create')) return () => gradient;
      return () => {};
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  });
  return { g: g as unknown as CanvasRenderingContext2D, words };
}

function scene(i: number, over: Partial<Scene> = {}): Scene {
  const level = LEVELS[i];
  const rings = level.solution.map((p) => ({ ...p, on: true }));
  const plan = fly(unlimited(level), rings);
  return {
    level, rings, selected: -1, dragging: false, phase: 'plan', plan, flight: null, ship: plan.samples[0], heading: 0, last: null,
    forecast: null, tracker: false, flashes: [], hand: false, time: 1, reducedMotion: false, ...over,
  };
}
const draw = (s: Scene) => {
  const { g, words } = fakeContext();
  drawScene(g, fitView(340, 340, 2), s);
  return words;
};

test('drips: one per step of ship time, spreading out after a boost', () => {
  const level = LEVELS[0];
  const d = drips(fly(unlimited(level), level.solution), 0.25);
  expect(d.length).toBe(Math.floor(fly(level, level.solution).tau / 0.25));
  expect(d.at(-1)!.x - d.at(-2)!.x).toBeGreaterThan((d[1].x - d[0].x) * 2);
});

test('the route changes colour with every boost', () => {
  const p = [P_LAUNCH, boost(P_LAUNCH), boost(boost(P_LAUNCH))];
  expect(new Set(p.map(speedColour)).size).toBe(3);
});

test('planning shows the speed after each ring, the names and the limits', () => {
  const words = draw(scene(4));
  expect(words).toContain('88% of light');
  expect(words).toContain('97% of light');
  expect(words).toContain('max 90% of light');
  expect(words).toContain('Epsilon Eridani');
});

test('a failed flight leaves its end marked; a missed moving star shows where it was', () => {
  expect(draw(scene(0, { rings: [{ ...trayHome(0, 1), on: false }], last: fly(LEVELS[0], []) }))).toContain('cure spoiled here');
  const miss = fly(LEVELS[5], [{ x: 250, y: 640 }, { x: 797, y: 121 }]);
  expect(miss.caught[0]).toBeNull();
  expect(draw(scene(5, { last: miss }))).toContain('star was here');
  expect(draw(scene(5))).not.toContain('star was here');
});

test('upgrades: the tracker shows moving stars ahead, the forecast marks where the cure would spoil', () => {
  expect(draw(scene(5, { tracker: true }))).toContain('star will be here');
  expect(draw(scene(0, { rings: [], plan: fly(unlimited(LEVELS[0]), []), forecast: fly(LEVELS[0], []) }))).toContain('cure would spoil here');
});

test('every level draws in every phase', () => {
  LEVELS.forEach((l, i) => {
    const flight = fly(l, l.solution);
    for (const ship of [flight.samples[0], flight.samples[Math.floor(flight.samples.length / 2)], flight.samples.at(-1)!]) {
      draw(scene(i, { phase: 'flight', flight, ship, flashes: [{ x: 500, y: 500, age: 0.4 }] }));
    }
    draw(scene(i, { hand: true, dragging: true, selected: 0, reducedMotion: true }));
  });
});

test('labels move out of the way and stay on the map', () => {
  const l = { text: '88% of light', x: 500, y: 500, px: 20, colour: '#fff', gap: 60 };
  const first = placeLabel(l, []);
  const second = placeLabel(l, [first]);
  expect(second[1] >= first[3] || second[3] <= first[1] || second[0] >= first[2] || second[2] <= first[0]).toBe(true);
  const edge = placeLabel({ ...l, x: 5, y: 5 }, []);
  expect(edge[0]).toBeGreaterThanOrEqual(0);
  expect(edge[1]).toBeGreaterThanOrEqual(0);
});
