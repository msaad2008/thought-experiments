// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LEVELS } from './levels';
import { fly, type Point } from './physics';
import { END_MS, advice, startLevel } from './play';
import { trayHome } from './render';

/** The map is mocked as a 500 px square at the page's top-left: 1 map unit = 0.5 px. */
const K = 0.5;
let dispose: (() => void) | null = null;
let pausedNow = false;
let frames: FrameRequestCallback[] = [];
let clock = 0;

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  clock = 1000;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 500));
});
afterEach(() => {
  dispose?.();
  dispose = null;
  pausedNow = false;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs the animation loop for `s` seconds. */
function run(s: number): void {
  for (let i = 0; i < Math.round(s * 20); i++) {
    clock += 50;
    const now = frames;
    frames = [];
    for (const f of now) f(clock);
  }
}
function setup(index: number, o: { classroom?: boolean; keepSetup?: boolean; upgrades?: string[] } = {}) {
  const stage = document.createElement('div');
  document.body.append(stage);
  const complete = vi.fn();
  const levels = vi.fn();
  dispose = startLevel(index, {
    stage, upgrades: new Set(o.upgrades ?? []), classroom: o.classroom ?? false, keepSetup: o.keepSetup ?? false, complete, levels, paused: () => pausedNow,
  });
  const [primary, middle, levelsBtn] = [...stage.querySelectorAll<HTMLButtonElement>('.gv-actions > button')];
  const canvas = stage.querySelector('canvas')!;
  const text = (q: string) => stage.querySelector(q)?.textContent ?? '';
  run(0.1);
  return { stage, canvas, primary, middle, levelsBtn, complete, levels, hint: () => text('.ar-hint'), status: () => text('.sr-only'), text };
}
type S = ReturnType<typeof setup>;
const ptr = (t: Element, type: string, p: Point, pointerType = 'mouse') =>
  t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, clientX: p.x * K, clientY: p.y * K, pointerType }));
function drag(s: S, from: Point, to: Point): void {
  ptr(s.canvas, 'pointerdown', from);
  ptr(s.canvas, 'pointermove', to);
  ptr(s.canvas, 'pointerup', to);
}
const place = (s: S, i: number) => LEVELS[i].solution.forEach((p, k) => drag(s, trayHome(k, LEVELS[i].rings), p));
const key = (s: S, k: string, shiftKey = false) => s.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }));

test('level 1: launching without the ring spoils the cure and says what to do', () => {
  const s = setup(0);
  expect(s.hint()).toBe(LEVELS[0].hint);
  s.primary.click();
  expect(s.primary.textContent).toBe('Stop');
  run(7);
  expect(s.hint()).toBe('The cure spoiled 1.6 light-years short. You still have a ring: drag it onto the route.');
  expect(s.primary.textContent).toBe('Launch again');
  expect(s.complete).not.toHaveBeenCalled();
});

test.each(LEVELS.map((l, i) => [l.title, i] as const))('%s: dragging the rings to the solution and launching wins 3 stars', (_t, i) => {
  const s = setup(i);
  place(s, i);
  s.primary.click();
  run(7);
  expect(s.status()).toBe('Delivered!');
  vi.advanceTimersByTime(END_MS);
  expect(s.complete).toHaveBeenCalledTimes(1);
  const [stars, text] = s.complete.mock.calls[0];
  expect(stars).toBe(3);
  const f = fly(LEVELS[i], LEVELS[i].solution);
  expect(text).toContain(`Earth waited ${f.t.toFixed(1)} years. The cure aged only ${f.tau.toFixed(1)}. ${LEVELS[i].insight}`);
  if (i === LEVELS.length - 1) expect(text).toContain(`${Math.round(2 * (f.t - f.tau))} years older than you`);
});

test('the clocks: both start at 0, the ship clock falls behind, limits count down', () => {
  const s = setup(7);
  expect(s.text('.ar-ship .ar-clock-note')).toBe('Cure lasts 10 years');
  expect(s.text('.ar-earth .ar-clock-note')).toBe('Colony has 27 years');
  place(s, 7);
  s.primary.click();
  run(4);
  const years = (q: string) => parseFloat(s.text(`${q} .ar-clock-value`));
  expect(years('.ar-earth')).toBeGreaterThan(years('.ar-ship') + 3);
  expect(s.text('.ar-ship .ar-clock-note')).toMatch(/^Cure: \d+\.\d years left$/);
  expect(setup(0).stage.querySelector('.ar-earth .ar-bar')).toBeNull(); // no deadline on level 1
});

test('a missed moving star: fewer stars, and the end text says how to look', () => {
  const s = setup(5);
  drag(s, trayHome(0, 2), { x: 250, y: 640 });
  drag(s, trayHome(1, 2), { x: 797, y: 121 });
  s.primary.click();
  run(7);
  vi.advanceTimersByTime(END_MS);
  expect(s.complete).toHaveBeenCalledWith(2, expect.stringContaining('You missed a moving star: retry with this setup'));
});

test('retry with this setup brings back the rings', () => {
  const s = setup(1);
  place(s, 1);
  s.primary.click();
  run(7);
  vi.advanceTimersByTime(END_MS);
  dispose!();
  const again = setup(1, { keepSetup: true });
  again.primary.click();
  run(7);
  vi.advanceTimersByTime(END_MS);
  expect(again.complete).toHaveBeenCalledWith(3, expect.any(String));
});

test('dragging a ring back to the tray removes it, Reset clears them all', () => {
  const s = setup(3);
  place(s, 3);
  expect(s.middle.disabled).toBe(false);
  drag(s, LEVELS[3].solution[0], { x: 500, y: 960 });
  expect(s.status()).toBe('Ring in the tray.');
  s.middle.click();
  expect(s.status()).toBe('All rings removed.');
  expect(s.middle.disabled).toBe(true);
});

test('a finger picks a tray ring up from below, so the ring stays visible', () => {
  const s = setup(0);
  const lift = 44 / K;
  ptr(s.canvas, 'pointerdown', trayHome(0, 1), 'touch');
  ptr(s.canvas, 'pointermove', { x: 205, y: 520 + lift }, 'touch');
  ptr(s.canvas, 'pointerup', { x: 205, y: 520 + lift }, 'touch');
  s.primary.click();
  run(7);
  expect(s.status()).toBe('Delivered!');
});

test('keyboard: Space puts a ring on the map, arrows move it, Delete removes it, Enter launches', () => {
  const s = setup(0);
  key(s, ' ');
  expect(s.status()).toMatch(/^Ring 1 of 1 selected\. The route goes through \d of 3 fixed stars\.$/);
  for (let i = 0; i < 40; i++) key(s, 'ArrowUp');
  key(s, 'Delete');
  expect(s.status()).toBe('Ring removed.');
  key(s, 'Enter');
  expect(s.status()).toBe('Launched.');
  key(s, 'Escape');
  expect(s.status()).toBe('Stopped.');
  expect(s.primary.textContent).toBe('Launch');
});

test('classroom: Solution places the rings, and a second quick tap does not clear them', () => {
  const s = setup(6, { classroom: true });
  expect(s.middle.textContent).toBe('Solution');
  s.middle.click();
  s.middle.click();
  s.primary.click();
  run(7);
  expect(s.status()).toBe('Delivered!');
});

test('the flight holds while the Physics panel is open, and Speed makes it faster', () => {
  const s = setup(0);
  s.primary.click();
  run(1);
  const year = s.text('.ar-earth .ar-clock-value');
  pausedNow = true;
  run(3);
  expect(s.text('.ar-earth .ar-clock-value')).toBe(year);
  pausedNow = false;
  s.middle.click();
  s.middle.click();
  expect(s.middle.textContent).toBe('Speed 4×');
  run(1.6);
  expect(s.primary.textContent).toBe('Launch again');
  s.primary.click();
  s.middle.click();
  s.middle.click(); // back to 1× for the other tests
  expect(s.middle.textContent).toBe('Speed 1×');
});

test('advice names the cause', () => {
  const l = LEVELS;
  const crash = fly(l[4], [{ x: 200, y: 300 }, { x: 310, y: 365 }]);
  expect(crash.outcome).toBe('crashed');
  expect(advice(crash, 0, false)).toBe('Crashed: too fast for the asteroids. Boost after them, or go round them.');
  const late = fly({ ...l[7], cure: 99, due: 10 }, []);
  expect(advice(late, 3, false)).toMatch(/^The colony ran out of time, \d+\.\d light-years short\./);
  const dusty = { ...l[0], cure: 3, dust: [{ x: 500, y: 520, r: 200 }] };
  expect(advice(fly(dusty, [{ x: 205, y: 520 }]), 0, true)).toContain('The dust slowed you down again');
  expect(advice(fly({ ...l[0], cure: 2 }, [{ x: 205, y: 520 }]), 0, false)).toContain('Boost sooner');
});

test('Levels leaves, and nothing completes after leaving', () => {
  const s = setup(0);
  place(s, 0);
  s.primary.click();
  run(7);
  dispose!();
  dispose = null;
  vi.advanceTimersByTime(END_MS * 2);
  expect(s.complete).not.toHaveBeenCalled();
});
