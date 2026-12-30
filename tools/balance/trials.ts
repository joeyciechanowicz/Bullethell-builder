import type { Commands } from '../../src/sim/combat/arena.ts';
import { HordeFight } from '../../src/sim/combat/horde-fight.ts';
import { ENEMIES, HORDE_KINDS, type HordeSetup } from '../../src/sim/content/enemies.ts';
import { MODULES, type ModuleId } from '../../src/sim/content/modules.ts';
import { STARTERS, STARTER_SHIELDS } from '../../src/sim/content/starters.ts';
import { PROJECTILE_LIMIT, STAGE_GRIDS, SUITS, TICKS_PER_SECOND } from '../../src/sim/content/tuning.ts';
import { Pipeline } from '../../src/sim/pipeline/pipeline.ts';
import type { Build, GridKind, ModuleCatalog, ModuleDef, Suit } from '../../src/sim/pipeline/types.ts';
import { bot } from '../../tests/horde-bot.ts';
import { defOf } from './mutate.ts';

export type Stage = keyof typeof SUITS;
export type HordeName = 'swarm' | 'line' | 'brutes' | 'mixed';

const HORDES: Readonly<Record<HordeName, Omit<HordeSetup, 'toughness'>>> = {
  swarm: { swarmer: 140, shooter: 0, brute: 0 },
  line: { swarmer: 0, shooter: 18, brute: 0 },
  brutes: { swarmer: 0, shooter: 0, brute: 7 },
  mixed: { swarmer: 50, shooter: 8, brute: 2 },
};
/** A shield fight should not be over before the shield is tired. */
const SHIELD_TOUGHNESS = 2;
/** Tough enough that even the best guns need most of the time. */
const TOUGHNESS: Readonly<Record<Stage, number>> = { early: 1.5, mid: 4, late: 10 };
const FIGHT_SECONDS = 25;
/** People react late, so the simulated player does too. */
const REACTION_TICKS = 18;
/** Judging a shield, they also stop dead for this long at a time, or good dodging would hide what it does. */
const STANDING_TICKS = 180;
/** How the suit's limits are shared out. They add up to a little over 1, as players choose their own split. */
const SHARE: Readonly<Record<GridKind, number>> = { gun: 0.75, shield: 0.35 };

/** One question to find good builds for: which stage, which grid and which horde. */
export interface Trial {
  kind: GridKind;
  stage: Stage;
  horde: HordeName;
}

export const TRIALS: readonly Trial[] = (['gun', 'shield'] as const).flatMap((kind) =>
  (Object.keys(SUITS) as Stage[]).flatMap((stage) => (Object.keys(HORDES) as HordeName[]).map((horde) => ({ kind, stage, horde }))),
);

export const nameOf = ({ kind, stage, horde }: Trial): string => `${kind}-${stage}-${horde}`;

export const gridFor = ({ kind, stage }: Trial) => STAGE_GRIDS[stage][kind];

/** The part of the suit this grid may use. */
export function allowance({ kind, stage }: Trial): Suit {
  const suit: Suit = SUITS[stage];
  return { ...suit, weightCap: suit.weightCap * SHARE[kind], idlePowerCap: suit.idlePowerCap * SHARE[kind] };
}

const PARTNER_GUN: Readonly<Record<Stage, string>> = { early: 'Twin charge', mid: 'Cooled loop', late: 'Twin resonator' };

/** Higher is better. A gun is judged on how fast it clears a horde, a shield on how much it keeps off you. */
export function score(trial: Trial, build: Build, catalog: ModuleCatalog = MODULES, seed = 1): number {
  const gun = trial.kind === 'gun' ? build : STARTERS.find((s) => s.name === PARTNER_GUN[trial.stage])!.build;
  const shield = trial.kind === 'gun' ? STARTER_SHIELDS[0].build : build;
  const setup: HordeSetup = { ...HORDES[trial.horde], toughness: TOUGHNESS[trial.stage] * (trial.kind === 'shield' ? SHIELD_TOUGHNESS : 1) };
  const fight = new HordeFight({ gun, shield }, catalog, SUITS[trial.stage], PROJECTILE_LIMIT.laptop, setup, seed);
  // Plays on past death, so there is always something to compare.
  fight.health = 1e9;

  const has = (id: ModuleId) => gun.placements.some((p) => p.module === id);
  const reach = has('long-barrel') || has('rail-barrel') ? 400 : has('nova-ring') ? 90 : has('mine-layer') ? 25 : 200;
  const danger = has('nova-ring') ? 60 : trial.kind === 'shield' ? 120 : 220;
  const late: Commands[] = Array.from({ length: REACTION_TICKS }, () => ({ moveX: 0, moveY: 0 }));
  let hurt = 0;
  const ticks = FIGHT_SECONDS * TICKS_PER_SECOND;
  for (let i = 0; i < ticks && fight.outcome === 'fighting'; i++) {
    const standing = trial.kind === 'shield' && Math.floor(i / STANDING_TICKS) % 2 === 1;
    late.push(standing ? { moveX: 0, moveY: 0 } : bot(fight, reach, danger));
    hurt += fight.step(late.shift()!).hurt;
  }

  if (trial.kind === 'shield') return 100 / (1 + hurt / 100);
  const health = HORDE_KINDS.reduce((sum, kind) => sum + setup[kind] * ENEMIES[kind].health * setup.toughness, 0);
  const cleared = fight.damageDealt / health;
  const early = fight.outcome === 'won' ? 1 - fight.seconds / FIGHT_SECONDS : 0;
  return (100 * (cleared + early)) / (1 + hurt / 1000);
}

/** Total damage in a short burst of fire, to throw out broken guns without a fight. */
export function quickOutput(trial: Trial, build: Build): number {
  if (trial.kind === 'shield') return 1;
  const sim = new Pipeline(build, MODULES, SUITS[trial.stage]);
  for (let i = 0; i < 12 * TICKS_PER_SECOND; i++) sim.step(true);
  return sim.totals.damageFired + sim.totals.burnFired;
}

/** Routing and barrels have no harmless version, so they are judged by taking them out. */
const TAKEN_OUT: ReadonlySet<string> = new Set<ModuleId>([
  'feeder', 'heavy-feeder', 'heat-feeder', 'splitter', 'merger', 'gate', 'crossover', 'overflow-valve', 'delay-coil', 'collector', 'phase-link',
  'conduit', 'conduit-left', 'conduit-right',
]);

/** The same build with one module doing nothing, to see whether it was any use. */
export function without(build: Build, module: ModuleId): { build: Build; catalog: ModuleCatalog } {
  const def = defOf(module);
  if (TAKEN_OUT.has(module) || def.inputs.length === 0 || def.outputs.length === 0) {
    return { build: { ...build, placements: build.placements.filter((p) => p.module !== module) }, catalog: MODULES };
  }
  const { process: _, echo: __, ...rest } = def;
  const dud: ModuleDef = { ...rest, idlePower: 0, process: (p) => ({ ticks: 4, outputs: [p] }) };
  return { build, catalog: { ...MODULES, [module]: dud } };
}
