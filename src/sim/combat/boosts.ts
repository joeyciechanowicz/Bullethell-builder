import { BOOST, BOOST_LEVELS, DOUBLE_CHANCE, isBoostable } from '../content/boosts.ts';
import type { ModuleId } from '../content/modules.ts';
import type { Build } from '../pipeline/types.ts';
import type { Loadout } from './arena.ts';

export interface BoostChoice {
  /** One that you wear. Every copy of it gets stronger. */
  module: ModuleId;
  /** The level it would reach. */
  level: number;
}

const boostableIn = (build?: Build): ModuleId[] => [...new Set(build?.placements.map((p) => p.module as ModuleId))].filter(isBoostable);

/** How much stronger crates have made your modules on this run. All of it is gone once the run ends. */
export class Boosts {
  private readonly levels = new Map<ModuleId, number>();
  private readonly inGun: readonly ModuleId[];
  private readonly worn: readonly ModuleId[];

  constructor({ gun, shield }: Loadout) {
    this.inGun = boostableIn(gun);
    this.worn = [...new Set([...this.inGun, ...boostableIn(shield)])];
  }

  level(module: ModuleId): number {
    return this.levels.get(module) ?? 0;
  }

  get list(): BoostChoice[] {
    return [...this.levels].map(([module, level]) => ({ module, level }));
  }

  take({ module, level }: BoostChoice): void {
    this.levels.set(module, level);
  }

  /** How much stronger a module is, as a share. */
  strength(module: ModuleId): number {
    return BOOST * this.level(module);
  }

  /** Only ever offers modules you wear that can still get stronger, one of them in your gun if it can. */
  offer(count: number, zone: number, random: () => number): BoostChoice[] {
    const picked: ModuleId[] = [];
    const draw = (from: readonly ModuleId[]) => {
      const free = from.filter((module) => this.level(module) < BOOST_LEVELS && !picked.includes(module));
      if (free.length > 0) picked.push(free[Math.floor(random() * free.length)]);
    };
    draw(this.inGun);
    while (picked.length < count) {
      const before = picked.length;
      draw(this.worn);
      if (picked.length === before) break;
    }
    return picked.map((module) => {
      const gain = random() < DOUBLE_CHANCE[zone] ? 2 : 1;
      return { module, level: Math.min(BOOST_LEVELS, this.level(module) + gain) };
    });
  }
}
