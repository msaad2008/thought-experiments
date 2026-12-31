import type { IntroCard, Upgrade } from '../../game-ui/types';

const svg = (inner: string): string =>
  `<svg viewBox="0 0 200 120" role="img" aria-hidden="true" focusable="false">${inner}</svg>`;

const BLUE = '#5fd0ff';
const GOLD = '#ffd25e';
const GREEN = '#6fe3a1';
const STROKE = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';

const earth = (x: number, y: number): string =>
  `<circle cx="${x}" cy="${y}" r="14" fill="#3b8ee0"/><circle cx="${x - 4}" cy="${y - 4}" r="5" fill="#4fc98a"/><circle cx="${x + 5}" cy="${y + 4}" r="5" fill="#4fc98a"/>`;
const colony = (x: number, y: number): string =>
  `<circle cx="${x}" cy="${y}" r="14" fill="#e0793f"/><circle cx="${x - 4}" cy="${y - 4}" r="5" fill="#f5a96b"/><circle cx="${x + 5}" cy="${y + 4}" r="5" fill="#f5a96b"/>`;
const ship = (x: number, y: number): string =>
  `<g transform="translate(${x} ${y})"><path d="M-11 -4 L-24 0 L-11 4 Z" fill="#ff7a3d"/><path d="M-12 -7 L4 -7 Q18 0 4 7 L-12 7 Z" fill="#e8f6ff"/></g>`;
/** The cure bar: `left` from 0 to 1. */
const cure = (x: number, y: number, left: number): string =>
  `<rect x="${x - 22}" y="${y - 6}" width="44" height="12" rx="6" fill="#0d1433"/><rect x="${x - 20}" y="${y - 4}" width="${40 * left}" height="8" rx="4" fill="${left < 0.25 ? '#ff7a5c' : GREEN}"/>`;
const ring = (x: number, y: number): string => `<ellipse cx="${x}" cy="${y}" rx="7" ry="20" stroke="${BLUE}" stroke-width="5" fill="none"/>`;
const star = (x: number, y: number): string => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 4 : 9;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(' ')}" fill="${GOLD}"/>`;
};
const dial = (x: number, y: number, colour: string, turn: number): string =>
  `<circle cx="${x}" cy="${y}" r="24" fill="#14305c" stroke="${colour}" stroke-width="4"/><path d="M${x} ${y} V${y - 17}" stroke="#fff" stroke-width="4" ${STROKE} transform="rotate(${turn} ${x} ${y})"/>`;
const dash = (d: string): string => `<path d="${d}" stroke="${BLUE}" stroke-width="3" stroke-dasharray="2 8" ${STROKE}/>`;

export const INTRO: IntroCard[] = [
  {
    text: 'A colony at another star needs a cure. But the cure spoils on the way.',
    art: svg(earth(24, 66) + dash('M46 66 H160') + colony(178, 66) + ship(96, 66) + cure(94, 44, 0.3)),
  },
  {
    text: 'Luckily, the faster you fly, the slower time runs on board.',
    art: svg(dial(56, 48, GREEN, 60) + dial(144, 48, BLUE, 250) + ship(58, 100) + earth(144, 98)),
  },
  {
    text: 'Drag boost rings into space. The ship flies from ring to ring, faster each time.',
    art: svg(earth(24, 90) + dash('M42 82 L84 42 L160 66') + ring(84, 42) + colony(178, 72) + ship(122, 54) + `<circle cx="92" cy="66" r="8" fill="#fff"/>`),
  },
  {
    text: 'Fly through the three stars, and get there before the cure spoils.',
    art: svg(earth(24, 90) + dash('M42 82 L96 34 L164 70') + star(62, 65) + star(118, 46) + star(142, 59) + colony(178, 78) + cure(178, 50, 0.6)),
  },
];

export const UPGRADES: Upgrade[] = [
  { id: 'forecast', name: 'Cure forecast', desc: 'See how fast the cure will age along your route, before you launch.', cost: 8 },
  { id: 'tracker', name: 'Star tracker', desc: 'See where a moving star will be when you pass it.', cost: 12 },
];

export const PHYSICS_HTML = `
<h3>Time runs slower on a fast ship</h3>
<p class="eq">γ = 1/√(1 − v²/c²)</p>
<p>v is your speed and c is the speed of light. Measured from Earth, a ship's clock ticks γ times slower. At 60% of light speed γ is 1.25, at 88% it is 2.1, and at 99.2% it is 8. The cure ages by the ship's clock, so speed keeps it fresh. In the game, each green dot behind the ship is the same amount of ship time: the dots spread out as you go faster.</p>

<h3>Speeds don't simply add up</h3>
<p class="eq">w = (u + v)/(1 + uv/c²)</p>
<p>The ship starts at 60% of light speed, and each ring adds another 60%. But 60% and 60% make 88%, not 120%. A second ring gives 97%, a third 99.2%, and you never reach 100%. The gain in speed gets smaller each time, while γ keeps growing.</p>

<h3>Two clocks for one trip</h3>
<p class="eq">Earth time = distance/v, ship time = Earth time/γ</p>
<p>Nothing outruns light: on Earth, a trip of 10 light-years always takes more than 10 years. On the ship it can take far less. The colony, and the stars that move, run on Earth's time.</p>

<h3>Who is really slow?</h3>
<p>While you coast, someone on the ship would say that Earth's clocks are the slow ones, and that is just as true. The two sides disagree about which far-away events happen at the same time. There is no such doubt when two clocks meet: when you arrive, your clock and the colony's stand side by side, and yours shows less time. For you, the route itself was shorter: distances along your path shrink by the same factor γ.</p>
<p>If you fly home again, you and your twin can stand face to face, and you will be younger. Your twin stayed on Earth, while you changed speed to turn round.</p>

<h3>What this game simplifies</h3>
<ul>
  <li>Boost rings don't exist. A real crew could not survive such a sudden push: a ship would have to speed up gently for years, with a huge amount of fuel. Turning and stopping are instant here too.</li>
  <li>The stars you travel to and their distances are real. The colonies, the dust clouds, the asteroids and the layout of the map are invented.</li>
  <li>The yellow stars are only targets. Real stars don't race round in circles.</li>
  <li>The 90% limit for asteroids is made up, but the danger is real: near light speed, even a grain of dust hits like a bomb.</li>
  <li>Earth and the colonies are treated as at rest relative to each other, with their clocks set to match.</li>
  <li>The trip plays as a time-lapse.</li>
</ul>
`;
