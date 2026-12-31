// The nine Antidote Run levels. Each JSON file carries a reference solution;
// levels.test.ts proves it delivers with all 3 stars and that the easy shortcuts do not.
import type { Course, Point } from './physics';
import l01 from './levels/01.json';
import l02 from './levels/02.json';
import l03 from './levels/03.json';
import l04 from './levels/04.json';
import l05 from './levels/05.json';
import l06 from './levels/06.json';
import l07 from './levels/07.json';
import l08 from './levels/08.json';
import l09 from './levels/09.json';

export interface Level extends Course {
  id: string;
  title: string;
  /** Shown while planning. */
  hint: string;
  /** Shown on the level-end screen. */
  insight: string;
  /** The real star the colony orbits. */
  star: string;
  /** How many boost rings the player gets. */
  rings: number;
  solution: Point[];
}

export const LEVELS: Level[] = [l01, l02, l03, l04, l05, l06, l07, l08, l09];
