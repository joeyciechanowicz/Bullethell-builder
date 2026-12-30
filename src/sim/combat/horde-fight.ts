import { ARRIVAL_RATE, ENEMY_KINDS, type EnemyKind, type HordeSetup, LONGEST_ARRIVAL_SECONDS } from '../content/enemies.ts';
import { TICKS_PER_SECOND } from '../content/tuning.ts';
import type { ModuleCatalog, Suit } from '../pipeline/types.ts';
import { ARENA_SIZE, type Commands, type Loadout } from './arena.ts';
import { Battle, type BattleStep } from './battle.ts';

const START = { x: ARENA_SIZE.width / 2, y: ARENA_SIZE.height / 2 };
/** Enemies never arrive closer to the player than this. */
const ARRIVAL_DISTANCE = 480;

/** One horde against one gun, until either the horde or the player is gone. */
export class HordeFight extends Battle {
  outcome: 'fighting' | 'won' | 'lost' = 'fighting';
  /** Including those still to arrive. */
  readonly total: number;

  private readonly toughness: number;
  private readonly arrivals: EnemyKind[];

  constructor(loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, setup: HordeSetup, seed = 1) {
    const total = ENEMY_KINDS.reduce((sum, kind) => sum + setup[kind], 0);
    super(loadout, catalog, suit, projectileLimit, START, total, seed);
    this.toughness = setup.toughness;
    this.arrivals = shuffled(ENEMY_KINDS.flatMap((kind) => Array<EnemyKind>(setup[kind]).fill(kind)), this.random);
    this.total = total;
    if (total === 0) this.outcome = 'won';
  }

  get left(): number {
    return this.total - this.kills;
  }

  step(commands: Commands): BattleStep {
    if (this.outcome === 'lost') return { fired: false, damage: [], hurt: 0, killed: [], pulses: [], arcs: [] };
    const result = this.attack(commands, () => this.arrive());
    if (this.outcome === 'won') return result;
    this.defend(result);
    if (this.health === 0) this.outcome = 'lost';
    else if (this.kills === this.total) {
      this.outcome = 'won';
      this.enemyShots = [];
    }
    return result;
  }

  private arrive(): void {
    const arrived = this.kills + this.enemies.length;
    const rate = Math.max(ARRIVAL_RATE, this.total / LONGEST_ARRIVAL_SECONDS);
    const due = Math.min(this.total, Math.ceil(((this.tick + 1) / TICKS_PER_SECOND) * rate));
    for (let i = arrived; i < due; i++) this.add(this.arrivals[i], this.edge(), this.toughness);
  }

  /** Somewhere along the walls, away from the player. */
  private edge(): { x: number; y: number } {
    const { width, height } = this.size;
    for (;;) {
      const along = this.random() * (width + height) * 2;
      const at =
        along < width * 2
          ? { x: along % width, y: along < width ? 0 : height }
          : { x: along < width * 2 + height ? 0 : width, y: (along - width * 2) % height };
      if (Math.hypot(at.x - this.player.x, at.y - this.player.y) >= ARRIVAL_DISTANCE) return at;
    }
  }
}

function shuffled<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
