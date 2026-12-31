import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GAMES } from '../../site/games';
import { INTRO, PHYSICS_HTML, UPGRADES } from './content';
import { LEVELS } from './levels';
import { P_LAUNCH, beta, boost, gamma } from './physics';

test('four intro cards, each with art', () => {
  expect(INTRO).toHaveLength(4);
  for (const c of INTRO) {
    expect(c.art).toContain('<svg');
    expect(c.text.length).toBeGreaterThan(0);
  }
});

test('upgrades', () => {
  expect(UPGRADES.map((u) => [u.id, u.cost])).toEqual([['forecast', 8], ['tracker', 12]]);
});

test('the numbers in the Physics panel match the game', () => {
  const p1 = boost(P_LAUNCH);
  const p3 = boost(boost(p1));
  expect(gamma(P_LAUNCH).toFixed(2)).toBe('1.25');
  expect([Math.round(beta(p1) * 100), gamma(p1).toFixed(1)]).toEqual([88, '2.1']);
  expect([(beta(p3) * 100).toFixed(1), gamma(p3).toFixed(0)]).toEqual(['99.2', '8']);
  expect(Math.round(beta(boost(p1)) * 100)).toBe(97);
  expect(PHYSICS_HTML).toContain('At 60% of light speed γ is 1.25, at 88% it is 2.1, and at 99.2% it is 8.');
  expect(PHYSICS_HTML).toContain('A second ring gives 97%, a third 99.2%');
});

test('registry and About agree with the levels', () => {
  const g = GAMES.find((x) => x.id === 'relativity')!;
  expect(g.status).toBe('live');
  expect(g.maxStars).toBe(LEVELS.length * 3);
  expect(readFileSync('about/index.html', 'utf8')).toContain(`Play Antidote Run</a>: ${LEVELS.length} levels`);
});
