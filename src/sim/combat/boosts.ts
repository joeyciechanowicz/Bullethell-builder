import {
  BOOST, BOOST_IDS, type BoostId, BOOSTS, DOUBLE_CHANCE, FLYING, halves, HEAT_LOVERS, mostLevels, PAIRS_FROM,
} from '../content/boosts.ts';
import type { ModuleId } from '../content/modules.ts';
import type { Shot } from '../pipeline/types.ts';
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
  private readonly modules: ReadonlySet<string>;
  private readonly hasShield: boolean;

  constructor({ gun, shield }: Loadout) {
    this.modules = new Set(gun.placements.map((p) => p.module));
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

  /** What this would make a pair with, out of what you have. */
  partners(id: BoostId): BoostId[] {
    return BOOST_IDS.flatMap((pair) => {
      const both = halves(pair);
      return both?.includes(id) ? both.filter((half) => half !== id && this.level(half) > 0) : [];
    });
  }

  /**
   * Never offers anything that would do nothing, and always something that suits the gun if it can.
   * A pair that is ready always gets a place.
   */
  offer(count: number, zone: number, now: Condition, random: () => number): BoostChoice[] {
    const useful = BOOST_IDS.filter((id) => this.level(id) < mostLevels(id) && this.helps(id, zone, now));
    const picked: BoostId[] = [];
    const draw = (from: readonly BoostId[]) => {
      const free = from.filter((id) => !picked.includes(id));
      if (free.length > 0) picked.push(free[Math.floor(random() * free.length)]);
    };
    draw(useful.filter(halves));
    draw(useful.filter((id) => !halves(id) && this.suits(id, now)));
    while (picked.length < Math.min(count, useful.length)) draw(useful);
    return picked.map((boost) => {
      const gain = random() < DOUBLE_CHANCE[zone] ? 2 : 1;
      return { boost, level: Math.min(mostLevels(boost), this.level(boost) + gain) };
    });
  }

  private helps(id: BoostId, zone: number, { health, mostHealth, heat }: Condition): boolean {
    const both = halves(id);
    if (both) return zone >= PAIRS_FROM && both.every((half) => this.level(half) > 0);
    switch (id) {
      case 'drill':
        return this.has(...FLYING);
      case 'wildfire':
        return this.has('igniter') || this.level('embers') > 0;
      case 'brittle':
        return this.has('chiller') || this.level('cold-rounds') > 0;
      case 'coolant':
        return heat >= 0.3 && !this.has(...HEAT_LOVERS);
      case 'patch-up':
        return health <= mostHealth * 0.75;
      default:
        return true;
    }
  }

  private suits(id: BoostId, { health, mostHealth, heat }: Condition): boolean {
    if (this.level(id) > 0 || this.partners(id).length > 0) return true;
    switch (id) {
      case 'embers':
        return this.has('igniter');
      case 'cold-rounds':
        return this.has('chiller');
      // Only offered once something sets them up.
      case 'wildfire':
      case 'brittle':
        return true;
      case 'volatile':
        return this.has('warhead', 'mine-layer', 'nova-ring');
      case 'drill':
        return this.has('scatter-muzzle', 'rail-barrel');
      case 'static':
        return this.has('nova-ring', 'scatter-muzzle');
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
    const damage = shot.damage * by;
    return {
      ...shot,
      damage,
      blast: shot.blast * by,
      burn: shot.burn + damage * BOOST.embers * this.level('embers'),
      chill: shot.chill + damage * BOOST.coldRounds * this.level('cold-rounds'),
      pierce: shot.pierce + BOOST.drill * this.level('drill'),
    };
  }

  /** The weaker shot that goes beside another, if there is one. */
  twin(shot: Shot): Shot | null {
    const share = BOOST.twinShot * this.level('twin-shot');
    if (share === 0) return null;
    return { ...shot, damage: shot.damage * share, blast: shot.blast * share, burn: shot.burn * share, chill: shot.chill * share };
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
}
