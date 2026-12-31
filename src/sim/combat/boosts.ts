import { BOOST, BOOST_IDS, BOOST_LEVELS, type BoostId, BOOSTS, DOUBLE_CHANCE, FLYING, HEAT_LOVERS, SOURCES } from '../content/boosts.ts';
import { MODULES, type ModuleId } from '../content/modules.ts';
import type { ModuleDef, Shot } from '../pipeline/types.ts';
import type { Loadout } from './arena.ts';

export interface BoostChoice {
  boost: BoostId;
  /** The level it would reach. */
  level: number;
}

/** How a run is going, for telling which boosts would help. */
export interface Condition {
  health: number;
  mostHealth: number;
  /** Of the gun's hottest module. */
  heat: number;
}

/** What you have picked up on this run. All of it is gone once the run ends. */
export class Boosts {
  private readonly levels = new Map<BoostId, number>();
  private readonly modules: ReadonlySet<ModuleId>;
  private readonly hasShield: boolean;

  constructor({ gun, shield }: Loadout) {
    this.modules = new Set(gun.placements.map((p) => p.module as ModuleId));
    this.hasShield = (shield?.placements.length ?? 0) > 0;
  }

  level(id: BoostId): number {
    return this.levels.get(id) ?? 0;
  }

  get list(): BoostChoice[] {
    return [...this.levels].map(([boost, level]) => ({ boost, level }));
  }

  take({ boost, level }: BoostChoice): void {
    if (!(BOOSTS[boost] as { once?: boolean }).once) this.levels.set(boost, level);
  }

  /** The modules in your gun that it makes stronger. None for boosts that suit any gun. */
  strengthens(id: BoostId): ModuleId[] {
    const { family } = BOOSTS[id];
    if (family === 'gun' || family === 'body') return [];
    return [...this.modules].filter((module) => (family === 'mix' ? (MODULES[module] as ModuleDef).needs : SOURCES[family].includes(module)));
  }

  /** Never offers anything that would do nothing, and always something that suits the gun if it can. */
  offer(count: number, zone: number, now: Condition, random: () => number): BoostChoice[] {
    const useful = BOOST_IDS.filter((id) => this.level(id) < BOOST_LEVELS && this.helps(id, now));
    const picked: BoostId[] = [];
    const draw = (from: readonly BoostId[]) => {
      const free = from.filter((id) => !picked.includes(id));
      if (free.length > 0) picked.push(free[Math.floor(random() * free.length)]);
    };
    // First something for its effects, if it has any that can still get stronger, or else whatever suits it.
    const stronger = useful.filter((id) => this.strengthens(id).length > 0);
    draw(stronger.length > 0 ? stronger : useful.filter((id) => this.suits(id, now)));
    while (picked.length < Math.min(count, useful.length)) draw(useful);
    return picked.map((boost) => {
      const gain = random() < DOUBLE_CHANCE[zone] ? 2 : 1;
      return { boost, level: Math.min(BOOST_LEVELS, this.level(boost) + gain) };
    });
  }

  private helps(id: BoostId, { health, mostHealth, heat }: Condition): boolean {
    switch (id) {
      case 'drill':
        return this.has(...FLYING);
      case 'coolant':
        return heat >= 0.3 && !this.has(...HEAT_LOVERS);
      case 'patch-up':
        return health <= mostHealth * 0.75;
      case 'stoke':
      case 'deep-freeze':
      case 'wide-blasts':
      case 'chain':
      case 'catalyst':
        return this.strengthens(id).length > 0;
      default:
        return true;
    }
  }

  private suits(id: BoostId, { health, mostHealth, heat }: Condition): boolean {
    if (this.level(id) > 0) return true;
    switch (id) {
      case 'drill':
        return this.has('scatter-muzzle', 'rail-barrel');
      case 'coolant':
        return heat >= 0.6;
      case 'plating':
        return !this.hasShield;
      case 'patch-up':
        return health <= mostHealth * 0.4;
      default:
        return false;
    }
  }

  private has(...modules: ModuleId[]): boolean {
    return modules.some((m) => this.modules.has(m));
  }

  /** What a shot becomes as it leaves the barrel. */
  shot(shot: Shot): Shot {
    const by = 1 + BOOST.heavyRounds * this.level('heavy-rounds');
    return {
      ...shot,
      damage: shot.damage * by,
      blast: shot.blast * by,
      arc: shot.arc * by,
      burn: shot.burn * by * (1 + BOOST.stoke * this.level('stoke')),
      chill: shot.chill * (1 + BOOST.deepFreeze * this.level('deep-freeze')),
      pierce: shot.pierce + BOOST.drill * this.level('drill'),
    };
  }

  /** The weaker shot that goes beside another, if there is one. */
  twin(shot: Shot): Shot | null {
    const share = BOOST.twinShot * this.level('twin-shot');
    if (share === 0) return null;
    return { ...shot, damage: shot.damage * share, blast: shot.blast * share, burn: shot.burn * share, chill: shot.chill * share, arc: shot.arc * share };
  }

  get gunSpeed(): number {
    return 1 + BOOST.overclock * this.level('overclock');
  }

  get cooling(): number {
    return 1 + BOOST.coolant * this.level('coolant');
  }

  /** How much of a hit gets to you. */
  get hurt(): number {
    return 1 - BOOST.plating * this.level('plating');
  }

  get walking(): number {
    return 1 + BOOST.lightFeet * this.level('light-feet');
  }

  /** Extra enemies that lightning jumps to. */
  get jumps(): number {
    return BOOST.chain * this.level('chain');
  }

  get blastReach(): number {
    return 1 + BOOST.wideBlasts * this.level('wide-blasts');
  }

  /** Multiplies what modules make of the elements. */
  get catalyst(): number {
    return 1 + BOOST.catalyst * this.level('catalyst');
  }
}
