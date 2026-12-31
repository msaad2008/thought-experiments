// The Antidote Run play view: dragging rings, the flight, and the clocks.
import { fitSky } from '../../game-ui/fit';
import { afterUnpaused, capturePointer } from '../../game-ui/play-helpers';
import type { LevelContext } from '../../game-ui/types';
import { LEVELS } from './levels';
import { P_LAUNCH, WORLD, beta, fly, gamma, starsCaught, unlimited, type Flight, type Point, type Sample } from './physics';
import { TRAY_TOP, fits, nearestFree, settle } from './place';
import { drawScene, fitView, trayHome, type Phase, type Ring, type View } from './render';

const TOAST_MS = 2600;
/** How long the delivery shows before the level end. */
export const END_MS = 1400;
/** A flight takes this long at 1×, whatever its length in years. */
export const FLIGHT_S = 6;
const GRAB_PX = 26;
/** A ring dragged from the tray by finger sits this far above it, so it stays visible. */
const TOUCH_LIFT_PX = 44;
const FLASH_S = 0.9;
/** Playback speeds in the order the Speed button cycles, kept across levels for this visit; never saved. */
const SPEEDS = [1, 2, 4, 0.5] as const;
let speedIx = 0;
const speedLabel = (v: number) => `${v === 0.5 ? '½' : v}×`;
/** Each level's rings and flight from its last delivery, for "Retry with this setup". This visit only; never saved. */
const lastRun = new Map<string, { rings: Ring[]; flight: Flight }>();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** What went wrong and what to change, in one or two sentences. */
export function advice(f: Flight, ringsLeft: number, dust: boolean): string {
  const short = `${f.shortBy.toFixed(1)} light-years short`;
  if (f.outcome === 'crashed') return `Crashed: too fast for the asteroids. ${dust ? 'Boost after them, go round them, or let dust slow you first.' : 'Boost after them, or go round them.'}`;
  if (f.outcome === 'late') return `The colony ran out of time, ${short}. The cure was still fresh, but too many years passed on Earth: find a shorter route.`;
  if (ringsLeft > 0) return `The cure spoiled ${short}. ${ringsLeft === 1 ? 'You still have a ring' : `You still have ${ringsLeft} rings`}: drag ${ringsLeft === 1 ? 'it' : 'them'} onto the route.`;
  const slowed = f.boosts.some((b) => f.samples.some((s) => s.t > b.t && s.p < b.p * 0.7));
  if (dust && slowed) return `The cure spoiled ${short}. The dust slowed you down again: go round it, or boost after it.`;
  return `The cure spoiled ${short}. Boost sooner: the longer you fly fast, the slower the cure ages.`;
}

export function startLevel(index: number, ctx: LevelContext): () => void {
  const level = LEVELS[index];
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const home = (i: number): Ring => ({ ...trayHome(i, level.rings), on: false });
  const kept = ctx.keepSetup ? lastRun.get(level.id) : undefined;
  const rings: Ring[] = kept ? kept.rings.map((r) => ({ ...r })) : Array.from({ length: level.rings }, (_, i) => home(i));

  let phase: Phase = 'plan';
  let selected = -1;
  let drag: { i: number; pointerId: number; off: Point } | null = null;
  let plan!: Flight;
  let forecast: Flight | null = null;
  let flight: Flight | null = null;
  let last: Flight | null = kept?.flight ?? null;
  let fails = 0;
  let solutionAt = -Infinity; // a quick second tap must not wipe the solution just placed
  let now = 0;
  let year = 0; // Earth's clock during the flight
  let at = 0; // index of the sample the ship has reached
  let ship!: Sample;
  let heading = 0;
  let boosted = 0;
  let flashes: { x: number; y: number; at: number }[] = [];
  let view: View | null = null;
  let raf = 0;
  let lastT: number | null = null;
  let toastTimer = 0;
  let cancelEnd = () => {};
  let disposed = false;

  // ----- DOM -----
  const root = el('div', 'gv');
  const sky = el('div', 'gv-sky');
  const canvas = el('canvas', 'gv-canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute(
    'aria-label',
    'Star map. Space selects the next boost ring and puts it on the map, arrow keys move it, Delete removes it, Enter launches.',
  );
  const toast = el('div', 'gv-toast');
  toast.setAttribute('aria-hidden', 'true'); // screen readers hear it once, through the status line
  sky.append(canvas, toast);

  const panel = el('div', 'gv-panel ar-panel');
  const hint = el('p', 'gv-hint ar-hint', level.hint);
  const clocks = el('div', 'ar-clocks');
  const makeClock = (name: string, cls: string, limited: boolean) => {
    const box = el('div', `ar-clock ${cls}`);
    const head = el('div', 'ar-clock-head');
    const dial = el('span', 'ar-dial');
    dial.setAttribute('aria-hidden', 'true');
    const hand = el('span', 'ar-hand');
    dial.append(hand);
    const words = el('span', 'ar-clock-words');
    const value = el('strong', 'ar-clock-value');
    words.append(el('span', 'ar-clock-name', name), value);
    head.append(dial, words);
    box.append(head);
    const bar = el('span', 'ar-bar');
    const fill = el('span', 'ar-bar-fill');
    bar.append(fill);
    const note = el('span', 'ar-clock-note');
    if (limited) box.append(bar, note);
    clocks.append(box);
    return { hand, value, bar, fill, note };
  };
  const shipClock = makeClock('Ship clock', 'ar-ship', true);
  const earthClock = makeClock('Earth clock', 'ar-earth', level.due !== undefined);

  const actions = el('div', 'gv-actions');
  const primary = el('button', 'cta', 'Launch');
  const middle = el('button', 'btn-ghost', 'Reset');
  const levelsBtn = el('button', 'btn-ghost', 'Levels');
  for (const b of [primary, middle, levelsBtn]) b.type = 'button';
  primary.addEventListener('click', () => (phase === 'flight' ? stop() : launch()));
  // One slot, one job at a time (the label says which): Speed in flight, Solution (classroom, no rings placed), otherwise Reset.
  middle.addEventListener('click', () => {
    if (drag || phase === 'done') return;
    if (phase === 'flight') {
      speedIx = (speedIx + 1) % SPEEDS.length;
      changed();
      say(`Flight speed ${speedLabel(SPEEDS[speedIx])}.`);
    } else if (offerSolution()) {
      level.solution.forEach((p, i) => (rings[i] = { ...p, on: true }));
      solutionAt = performance.now();
      changed();
      showToast('Solution placed. Now launch!');
    } else if (performance.now() - solutionAt >= 800) {
      rings.forEach((_, i) => (rings[i] = home(i)));
      selected = -1;
      last = null;
      hint.textContent = level.hint;
      changed();
      say('All rings removed.');
    }
  });
  levelsBtn.addEventListener('click', () => ctx.levels());
  actions.append(primary, middle, levelsBtn);
  const status = el('p', 'sr-only');
  status.setAttribute('aria-live', 'polite');
  panel.append(hint, clocks, actions, status);
  root.append(sky, panel);
  ctx.stage.replaceChildren(root);

  // ----- helpers -----
  const say = (text: string) => (status.textContent = text);
  const placed = () => rings.filter((r) => r.on);
  const others = (i: number) => rings.filter((r, j) => r.on && j !== i);
  const offerSolution = () => ctx.classroom && phase === 'plan' && placed().length === 0;

  function showToast(text: string): void {
    say(text);
    toast.textContent = text;
    toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('on'), TOAST_MS);
  }

  /** For a screen reader: what the route does as planned. */
  function describePlan(): string {
    const fixed = level.stars.filter((s) => !s.T).length;
    const hits = level.stars.filter((s, i) => !s.T && plan.caught[i] !== null).length;
    return `The route goes through ${hits} of ${fixed} fixed stars.`;
  }

  function showClocks(): void {
    const set = (c: typeof shipClock, years: number, limit: number | undefined, words: [string, string, string]) => {
      c.value.textContent = `${years.toFixed(1)} years`;
      c.hand.style.transform = `rotate(${(years % 1) * 360}deg)`;
      if (limit === undefined) return;
      const left = Math.max(0, 1 - years / limit);
      c.fill.style.transform = `scaleX(${left})`;
      c.bar.classList.toggle('low', left < 0.2);
      c.note.textContent = phase === 'plan' ? `${words[0]} ${limit} years` : left <= 0 ? words[2] : `${words[1]}: ${(limit - years).toFixed(1)} years left`;
    };
    set(shipClock, ship.tau, level.cure, ['Cure lasts', 'Cure', 'Cure spoiled']);
    set(earthClock, ship.t, level.due, ['Colony has', 'Colony', 'Colony out of time']);
  }

  /** Something about the setup or the phase changed: re-plan the route and refresh the controls. */
  function changed(): void {
    if (phase === 'plan') {
      const here = placed();
      plan = fly(unlimited(level), here);
      forecast = ctx.upgrades.has('forecast') ? fly(level, here) : null;
      ship = plan.samples[0];
      const next = plan.route[1];
      heading = Math.atan2(next.y - level.earth.y, next.x - level.earth.x);
    }
    const flying = phase === 'flight';
    primary.textContent = flying ? 'Stop' : fails ? 'Launch again' : 'Launch';
    primary.className = flying ? 'btn-ghost' : 'cta';
    primary.disabled = phase === 'done';
    const speed = SPEEDS[speedIx];
    middle.textContent = flying ? `Speed ${speedLabel(speed)}` : offerSolution() ? 'Solution' : 'Reset';
    if (flying) middle.setAttribute('aria-label', `Flight speed ${speed === 0.5 ? 'half' : speedLabel(speed)}. Press to change.`);
    else middle.removeAttribute('aria-label');
    middle.disabled = phase === 'done' || (phase === 'plan' && !offerSolution() && placed().length === 0);
    levelsBtn.disabled = phase === 'done'; // the level end is on its way
    showClocks();
    if (reduced) draw(); // with reduced motion an idle map is not redrawn every frame
  }

  function draw(): void {
    const g = view && canvas.getContext('2d');
    if (!view || !g) return;
    drawScene(g, view, {
      level, rings, selected, dragging: drag !== null, phase, plan, flight, ship, heading, last, forecast,
      tracker: ctx.upgrades.has('tracker'),
      flashes: flashes.map((f) => ({ x: f.x, y: f.y, age: now - f.at })),
      hand: index === 0 && phase === 'plan' && fails > 0 && placed().length === 0 && !drag,
      time: now,
      reducedMotion: reduced,
    });
  }

  function resize(): void {
    const r = canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    view = fitView(r.width, r.height, dpr);
    draw();
  }
  function onWindowResize(): void {
    fitSky(root, sky);
    resize();
  }

  // ----- flight -----
  function launch(): void {
    if (phase !== 'plan' || drag) return;
    flight = fly(level, placed());
    last = null;
    phase = 'flight';
    year = 0;
    at = 0;
    boosted = 0;
    flashes = [];
    selected = -1;
    toast.classList.remove('on');
    changed();
    speedLine();
    say('Launched.');
  }

  function stop(): void {
    if (phase !== 'flight') return;
    phase = 'plan';
    flight = null;
    hint.textContent = level.hint;
    changed();
    say('Stopped.');
  }

  function speedLine(): void {
    const text = `Flying at ${Math.round(beta(ship.p) * 100)}% of light speed. Time on board runs ${gamma(ship.p).toFixed(1)}× slower than on Earth.`;
    if (hint.textContent !== text) hint.textContent = text;
  }

  /** Moves the flight on by `dt` real seconds of watching. */
  function advance(dt: number): void {
    const f = flight!;
    year += (dt * plan.t) / FLIGHT_S;
    const end = f.samples.length - 1;
    while (at < end && f.samples[at + 1].t <= year) at++;
    const a = f.samples[at];
    const b = f.samples[Math.min(end, at + 1)];
    const k = b.t > a.t ? (year - a.t) / (b.t - a.t) : 0;
    ship = at === end ? a : { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, t: year, tau: a.tau + (b.tau - a.tau) * k, p: b.p };
    if (b !== a) heading = Math.atan2(b.y - a.y, b.x - a.x);
    while (boosted < f.boosts.length && f.boosts[boosted].t <= ship.t) {
      const q = f.boosts[boosted++];
      flashes.push({ x: q.x, y: q.y, at: now });
      say(`Boost. ${Math.round(beta(q.p) * 100)}% of light speed.`);
    }
    speedLine();
    showClocks();
    if (at === end) land(f);
  }

  function land(f: Flight): void {
    if (f.outcome !== 'delivered') {
      last = f;
      flight = null;
      phase = 'plan';
      fails++;
      const text = advice(f, level.rings - placed().length, level.dust.length > 0);
      hint.textContent = text;
      changed();
      say(text);
      return;
    }
    phase = 'done';
    lastRun.set(level.id, { rings: rings.map((r) => ({ ...r })), flight: f });
    changed();
    showToast('Delivered!');
    const stars = starsCaught(f);
    let text = `Earth waited ${f.t.toFixed(1)} years. The cure aged only ${f.tau.toFixed(1)}.`;
    const missed = level.stars.some((s, i) => s.T && f.caught[i] === null);
    text += missed ? ' You missed a moving star: retry with this setup to see where it was as you passed.' : ` ${level.insight}`;
    if (index === LEVELS.length - 1 && !missed) text += ` Fly home the same way and your twin on Earth would be ${Math.round(2 * (f.t - f.tau))} years older than you.`;
    cancelEnd = afterUnpaused(END_MS, ctx.paused, () => {
      if (!disposed) ctx.complete(stars, text);
    });
  }

  function frame(t: number): void {
    raf = requestAnimationFrame(frame);
    const sec = t / 1000;
    const dt = lastT === null ? 0 : Math.min(0.1, Math.max(0, sec - lastT));
    lastT = sec;
    const flying = phase === 'flight';
    if (!ctx.paused()) {
      now += dt;
      if (flying) advance(dt * SPEEDS[speedIx]);
      flashes = flashes.filter((f) => now - f.at < FLASH_S);
    }
    if (flying || !reduced) draw();
  }

  function onVisibility(): void {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf && !disposed) {
      lastT = null; // no catch-up for the time spent hidden
      raf = requestAnimationFrame(frame);
    }
  }

  // ----- planning input -----
  function toWorld(e: PointerEvent): Point | null {
    if (!view) return null;
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.ox) / view.k, y: (e.clientY - r.top - view.oy) / view.k };
  }

  function down(e: PointerEvent): void {
    if (phase !== 'plan' || drag || !e.isPrimary || e.button !== 0) return;
    const w = toWorld(e);
    if (!w || !view) return;
    e.preventDefault(); // no text selection from the press itself
    canvas.focus({ preventScroll: true });
    const reach = Math.max(60, GRAB_PX / view.k);
    let hit = -1;
    let best = reach;
    rings.forEach((r, i) => {
      const d = Math.hypot(r.x - w.x, r.y - w.y);
      if (d < best) [best, hit] = [d, i];
    });
    selected = hit;
    if (hit < 0) return changed();
    const r = rings[hit];
    const lift = !r.on && e.pointerType === 'touch' ? TOUCH_LIFT_PX / view.k : 0;
    drag = { i: hit, pointerId: e.pointerId, off: { x: r.x - w.x, y: r.y - w.y - lift } };
    capturePointer(canvas, e.pointerId);
    changed();
  }

  function move(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const w = toWorld(e);
    if (!w) return;
    const p = { x: w.x + drag.off.x, y: w.y + drag.off.y };
    if (p.y >= TRAY_TOP) rings[drag.i] = { x: Math.min(WORLD - 50, Math.max(50, p.x)), y: Math.min(WORLD - 40, p.y), on: false };
    else {
      const q = settle(p, level, others(drag.i));
      if (q) rings[drag.i] = { ...q, on: true }; // boxed in: it stays at the last good spot
    }
    changed();
  }

  function up(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { i } = drag;
    drag = null;
    if (!rings[i].on) {
      rings[i] = home(i);
      selected = -1;
    }
    changed();
    say(rings[i].on ? describePlan() : 'Ring in the tray.');
  }

  function remove(i: number): void {
    rings[i] = home(i);
    selected = -1;
    changed();
    say('Ring removed.');
  }

  function keyDown(e: KeyboardEvent): void {
    if (phase === 'flight' && e.key === 'Escape') {
      e.preventDefault();
      stop();
      return;
    }
    if (phase !== 'plan' || drag) return;
    const onButton = (e.target as HTMLElement).tagName === 'BUTTON';
    if (e.key === 'Enter' && !onButton) {
      e.preventDefault();
      launch();
    } else if (e.key === ' ' && !onButton) {
      e.preventDefault();
      const i = (selected + 1) % rings.length;
      if (!rings[i].on) {
        const p = nearestFree(level, others(i));
        if (!p) return showToast('No room for another ring.');
        rings[i] = { ...p, on: true };
      }
      selected = i;
      changed();
      say(`Ring ${i + 1} of ${rings.length} selected. ${describePlan()}`);
    } else if (selected >= 0 && rings[selected].on) {
      const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const dir = dirs[e.key];
      if (dir) {
        e.preventDefault();
        const step = e.shiftKey ? 50 : 10;
        const p = { x: rings[selected].x + dir[0] * step, y: rings[selected].y + dir[1] * step };
        if (!fits(p, level, others(selected))) return void say("Can't move there.");
        rings[selected] = { ...p, on: true };
        changed();
        say(describePlan());
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove(selected);
      }
    }
  }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  root.addEventListener('keydown', keyDown);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('resize', onWindowResize);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(sky);

  ship = { ...level.earth, t: 0, tau: 0, p: P_LAUNCH };
  changed();
  onWindowResize();
  // Web fonts can land after the first fit and make the panel taller: fit again (not mid-flight).
  document.fonts?.ready.then(() => {
    if (!disposed && phase === 'plan') onWindowResize();
  });
  if (!document.hidden) raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(toastTimer);
    cancelEnd();
    ro?.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('resize', onWindowResize);
    ctx.stage.replaceChildren();
  };
}
