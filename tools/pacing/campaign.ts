import {
  bank, canImprove, canTake, gradeIn, hunt, improveSuit, isOpen, type Loot, missing, nextStep, openThreat, owned, type Place, roadAhead, startingLoot, suitPrice, upgrade, wear,
} from '../../src/sim/collection.ts';
import { benchTest, shieldTest } from '../../src/sim/bench.ts';
import { Expedition } from '../../src/sim/combat/expedition.ts';
import { HordeFight } from '../../src/sim/combat/horde-fight.ts';
import { atThreat, homeOf, LEVEL_IDS, LEVELS, type LevelId } from '../../src/sim/content/levels.ts';
import { gradeOf, WORTH } from '../../src/sim/content/loot.ts';
import { MODULES, type ModuleId } from '../../src/sim/content/modules.ts';
import { ALL_STARTERS, STARTER_SHIELDS } from '../../src/sim/content/starters.ts';
import { gridAt, suitAt, SUIT_PARTS, type SuitLevels, type SuitPart } from '../../src/sim/content/suit-parts.ts';
import { buildLoad } from '../../src/sim/pipeline/grid.ts';
import type { Build, GridKind, Suit } from '../../src/sim/pipeline/types.ts';
import { createRandom } from '../../src/sim/random.ts';
import { explore } from '../../tests/explorer.ts';
import { Mutator } from '../balance/mutate.ts';

/** One expedition of a playthrough, and what it led to. */
export interface Trip {
  level: LevelId;
  threat: number;
  /** Played for its loot, not to get further. */
  farming: boolean;
  minutes: number;
  outcome: 'beaten' | 'home' | 'lost';
  scrap: number;
  cores: number;
  /** Modules never found before. */
  discovered: ModuleId[];
  stars: number;
  suitParts: SuitPart[];
  gun: string;
  shield: string;
  /** How strong the gun is, in damage per second. */
  strength: number;
  build: Build;
  /** The module whose parts it looked for. */
  hunted: ModuleId | null;
  /** Breakthroughs it learned afterwards. */
  learned: ModuleId[];
  /** Average grade of what is worn, conduits aside. */
  grade: number;
  /** Total scrap and cores in hand afterwards. */
  purse: [scrap: number, cores: number];
}

/** Where a playthrough has got to. */
export interface Save {
  loot: Loot;
  /** The gun it has made for itself. */
  own?: Build;
}

interface Gear {
  gun: Build;
  shield: Build;
  names: [gun: string, shield: string];
}

/** Tries at a level before going back for better gear, and trips back before trying again. */
const TRIES = 2;
const TRIPS_BACK = 2;
/** Changes it tries on its gun after every trip. */
const IDEAS = 300;
/** How much stronger it must be before it goes back to farm where it died. */
const WISER = 1.15;
/** Takes the part from one crate in this many when trying to get further, and from every crate when farming. */
const PART_EVERY = 3;
/** What it calls its gun once it has changed it. */
const OWN = 'Own';
/** Long enough for the slowest runs, but nobody would wait around for longer. */
const LONGEST_RUN = 12 * 60;

/** Plays on from this save until a level is beaten or there have been this many trips. */
export function campaign(seed: number, from: Save | undefined, last: LevelId, mostTrips: number, report: (trip: Trip, save: Save) => void): void {
  let loot = from?.loot ?? startingLoot();
  let tries = 0;
  let back = 0;
  let own = from?.own;
  /** How strong it was when it last died farming in each place. */
  const deaths = new Map<string, number>();
  for (let i = 0; i < mostTrips; i++) {
    const goal = LEVEL_IDS.find((level) => loot.beaten[level] === undefined);
    if (!goal || loot.beaten[last] !== undefined) return;
    const gear = tinker(loot, bestGear(loot, loot.suit, own), createRandom(seed * 7919 + i));
    if (gear.names[0] === OWN) own = gear.gun;
    const farming = tries >= TRIES && back < TRIPS_BACK && goal !== LEVEL_IDS[0];
    if (!farming && tries >= TRIES) tries = back = 0;
    const power = strength(wear(loot, gear).gun, suitAt(loot.suit));
    const tooHard = (place: Place) => power < (deaths.get(nameOf(place)) ?? 0) * WISER;
    const place = farming ? richest(loot, goal, gear, tooHard) : { level: goal, threat: 1 };

    loot = hunt(loot, mostWanted(loot, gear, power));
    const worn = wear(loot, gear);
    const run = new Expedition(worn, MODULES, suitAt(loot.suit), 1000, { ...place, seed: seed * 1000 + i, legendaries: loot.legendaries, hunted: loot.hunted });
    // Going back for loot in the level it is stuck at, it leaves the boss alone.
    explore(run, { zones: 3, partEvery: farming ? 1 : PART_EVERY, boss: place.level !== goal || !farming }, LONGEST_RUN);
    const home = run.outcome === 'home';
    const before = loot;
    if (home) loot = bank(loot, run.haul);
    else if (farming) deaths.set(nameOf(place), power);
    const known = Object.keys(before.modules);
    const spent = spend(loot, gear);
    loot = spent.loot;

    if (farming) back++;
    else if (home && run.haul.boss) tries = back = 0;
    else tries++;
    report({
      ...place,
      farming,
      minutes: run.seconds / 60,
      outcome: !home ? 'lost' : run.haul.boss ? 'beaten' : 'home',
      scrap: home ? run.haul.scrap : 0,
      cores: home ? run.haul.cores : 0,
      discovered: (Object.keys(loot.modules) as ModuleId[]).filter((id) => !known.includes(id)),
      stars: spent.stars,
      suitParts: spent.suitParts,
      hunted: before.hunted ?? null,
      learned: (Object.keys(loot.modules) as ModuleId[]).filter((id) => roadAhead(loot, id)?.tier !== roadAhead(before, id)?.tier && before.modules[id]),
      gun: gear.names[0],
      shield: gear.names[1],
      strength: power,
      grade: averageGrade(before, gear),
      purse: [loot.scrap, loot.cores],
      build: worn.gun,
    }, { loot, own });
  }
}

const nameOf = ({ level, threat }: Place): string => `${level} ${threat}`;

/** Modules in the gear that can be found, each once. */
const worth = ({ gun, shield }: Gear): ModuleId[] =>
  [...new Set([...gun.placements, ...shield.placements].map((p) => p.module as ModuleId))].filter((id) => homeOf(id) !== undefined);

const averageGrade = (loot: Loot, gear: Gear): number => {
  const ids = worth(gear);
  return ids.reduce((sum, id) => sum + gradeIn(loot, id), 0) / ids.length;
};

/** The module in its gun whose next breakthrough does the most for what it takes. */
function mostWanted(loot: Loot, gear: Gear, power: number): ModuleId | null {
  const suit = suitAt(loot.suit);
  const inGun = worth(gear).filter((id) => gear.gun.placements.some((p) => p.module === id));
  const wanted = inGun.flatMap((id) => {
    const road = roadAhead(loot, id);
    if (!road) return [];
    const then = { ...loot, modules: { ...loot.modules, [id]: { grade: gradeOf(road.tier), spare: 0 } } };
    return [{ id, value: Math.log(strength(wear(then, gear).gun, suit) / power) / (WORTH[road.tier] * (1.05 - road.progress)) }];
  });
  return wanted.sort((a, b) => b.value - a.value)[0]?.id ?? null;
}

/** Where to find what the gear needs most, as hard as it can be without being harder than the goal. */
function richest(loot: Loot, goal: LevelId, gear: Gear, tooHard: (place: Place) => boolean): Place {
  const wanted = worth(gear);
  const inGun = new Set(gear.gun.placements.map((p) => p.module));
  const limit = LEVELS[goal].stretches[0].toughness;
  const places = LEVEL_IDS.filter((level) => isOpen(loot, { level, threat: 1 })).flatMap((level) =>
    Array.from({ length: openThreat(loot, LEVELS[level].cluster) }, (_, i) => ({ level, threat: i + 1 })).filter(
      ({ threat }) => threat === 1 || (isOpen(loot, { level, threat }) && atThreat(LEVELS[level], threat).stretches[0].toughness <= limit),
    ),
  );
  const value = ({ level, threat }: Place) => {
    const { modules, tiers, scrap } = atThreat(LEVELS[level], threat).stretches[2];
    // The next Threat only opens once all of a cluster is beaten.
    const opens = (loot.beaten[level] ?? 0) < threat ? 3 : 1;
    const useful = modules.filter((id) => wanted.includes(id));
    // Damage is what barriers ask for, and whatever has fallen behind is the quickest to improve.
    return useful.reduce((sum, id) => sum + (inGun.has(id) && MODULES[id].gains ? 4 : 1) / (1 + gradeIn(loot, id)), 0) * ((1 + 16 * tiers.rare + 256 * tiers.epic) / modules.length) * Math.sqrt(scrap) * opens;
  };
  return places.filter((place) => !tooHard(place)).sort((a, b) => value(b) - value(a))[0] ?? { level: LEVEL_IDS[0], threat: 1 };
}

/** Raises whatever is worn first, and then whichever part of the suit is cheapest. */
function spend(from: Loot, gear: Gear): { loot: Loot; stars: number; suitParts: SuitPart[] } {
  let loot = from;
  let stars = 0;
  const suitParts: SuitPart[] = [];
  for (const id of worth(gear)) {
    for (let step = nextStep(loot, id); step && canTake(loot, step); step = nextStep(loot, id)) {
      loot = upgrade(loot, id);
      stars++;
    }
  }
  for (;;) {
    const part = SUIT_PARTS.filter((p) => canImprove(loot, p)).sort((a, b) => suitPrice(loot, a)!.scrap - suitPrice(loot, b)!.scrap)[0];
    if (!part) return { loot, stars, suitParts };
    loot = improveSuit(loot, part);
    suitParts.push(part);
  }
}

/** Tries small changes to the gun with the modules, room and suit there are, and keeps whatever is better. */
function tinker(loot: Loot, gear: Gear, random: () => number): Gear {
  const suit = suitAt(loot.suit);
  const { weight, idlePower } = buildLoad(gear.shield, MODULES);
  const share = { ...suit, weightCap: suit.weightCap - weight, idlePowerCap: suit.idlePowerCap - idlePower };
  const mutator = new Mutator('gun', share, random, undefined, (id) => owned(loot, id));
  // Named afresh, as the mutator starts counting again each time.
  let gun: Build = { ...gridAt(loot.suit, 'gun'), placements: gear.gun.placements.map((p, i) => ({ ...p, id: `p${i}` })) };
  let best = strength(gun, suit);
  let changed = false;
  for (let i = 0; i < IDEAS; i++) {
    const idea = wear(loot, { gun: mutator.mutate(gun), shield: gear.shield }).gun;
    if (!mutator.fits(idea)) continue;
    const score = strength(idea, suit, best);
    if (score > best * 1.01) {
      gun = idea;
      best = score;
      changed = true;
    }
  }
  return changed ? { ...gear, gun, names: [OWN, gear.names[1]] } : gear;
}

/** Whether one part of the suit is good enough for this gear. */
function carries(suit: SuitLevels, { gun, shield }: Gear, part: 'weight' | 'power' | GridKind): boolean {
  if (part === 'gun' || part === 'shield') {
    const build = part === 'gun' ? gun : shield;
    const grid = gridAt(suit, part);
    return build.width <= grid.width && build.height <= grid.height;
  }
  const [one, other] = [buildLoad(gun, MODULES), buildLoad(shield, MODULES)];
  const { weightCap, idlePowerCap } = suitAt(suit);
  return part === 'weight' ? one.weight + other.weight <= weightCap : one.idlePower + other.idlePower <= idlePowerCap;
}

const scores = new Map<string, number>();
function scored(key: string, score: () => number): number {
  if (!scores.has(key)) scores.set(key, score());
  return scores.get(key)!;
}

/** The strongest of its own gun and the ready-made builds that this suit carries and whose modules have all been found. */
function bestGear(loot: Loot, levels: SuitLevels, own?: Build): Gear {
  const suit = suitAt(levels);
  const guns = [...ALL_STARTERS.gun, ...(own ? [{ name: OWN, build: own }] : [])].filter((s) => missing(loot, s.build).length === 0);
  const shields = STARTER_SHIELDS.filter((s) => missing(loot, s.build).length === 0);
  let best: { gear: Gear; score: number } | undefined;
  for (const gun of guns) {
    for (const shield of shields) {
      const worn = wear(loot, { gun: gun.build, shield: shield.build });
      const gear: Gear = { ...worn, names: [gun.name, shield.name] };
      if (!(['gun', 'shield', 'weight', 'power'] as const).every((part) => carries(levels, gear, part))) continue;
      const key = `${levels.battery}|${JSON.stringify(worn.gun.placements)}`;
      const harm = scored(key, () => strength(worn.gun, suit));
      const guard = scored(`${key}|${shield.name}|${JSON.stringify(worn.shield.placements.map((p) => p.grade))}`, () => shieldTest(worn.shield, worn.gun, MODULES, suit).stopped);
      const score = harm * (1 + guard);
      if (!best || score > best.score) best = { gear, score };
    }
  }
  return best!.gear;
}

/** How good a gun is against a crowd and against somebody big at once. Below `least` it may give up early, with 0. */
export function strength(gun: Build, suit: Suit, least = 0): number {
  const { damagePerSecond, burnPerSecond } = benchTest(gun, MODULES, suit);
  const single = damagePerSecond + burnPerSecond;
  // Even the best effects don't do this much more to a crowd.
  if (single * 2 < least) return 0;
  // By somebody who can't die.
  const fight = new HordeFight({ gun }, MODULES, suit, 1000, { swarmer: 60, shooter: 0, brute: 3, toughness: 6 }, 1);
  while (fight.seconds < 12 && fight.outcome === 'fighting') {
    fight.health = 100;
    fight.step({ moveX: 0, moveY: 0 });
  }
  return Math.sqrt((single * fight.damageDealt) / fight.seconds);
}
