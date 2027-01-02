import { EFFECT, SLOWED, type Trick } from '../content/effects.ts';
import { TICKS_PER_SECOND } from '../content/tuning.ts';
import type { Tricks } from '../pipeline/types.ts';
import type { Blast, Hit, Target } from './projectiles.ts';

const DT = 1 / TICKS_PER_SECOND;
/** The oldest go out first. */
const MOST_POOLS = 24;
/** Fire that lands this near to a pool feeds it, instead of making another. */
const POOL_MERGE = 45;
/** A pool with less than this left goes out. */
const POOL_LEAST = 0.2;

/** Whoever effects can happen to. */
export interface Victim extends Target {
  /** Burn damage still to come. */
  burning: number;
  /** Slows it down until it wears off. */
  chilled: number;
  /** How strongly it passes its fire on when it dies. */
  wild: number;
}

/** Electricity, jumping from one place to another. */
export interface Arc {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  burns: boolean;
}

/** Ground that is on fire. */
export interface Pool {
  x: number;
  y: number;
  radius: number;
  /** Burn it can still give to everyone in it. */
  fuel: number;
}

type Spot = { x: number; y: number };

/** What the place where it happens takes care of. */
export interface Scene<T extends Victim> {
  /** Everyone within reach of a spot, nearest first. */
  near(at: Spot, reach: number, most: number): T[];
  /** Damage that armour can stop. */
  hit(target: T, damage: number): void;
  /** Damage that nothing stops. */
  wound(target: T, damage: number, burn: boolean): void;
}

/** What shots do besides their damage. The same in every place there is to shoot in. */
export class Effects<T extends Victim> {
  /** Lightning in this step. */
  arcs: Arc[] = [];
  pools: Pool[] = [];
  /** Damage dealt beyond what was fired. */
  extra = 0;
  jumps: number = EFFECT.jumps;
  /** Multiplies what every trick does. */
  strength = 1;

  private readonly scene: Scene<T>;

  constructor(scene: Scene<T>) {
    this.scene = scene;
  }

  private power(tricks: Tricks | undefined, trick: Trick): number {
    return (tricks?.[trick] ?? 0) * this.strength;
  }

  strike({ target, damage, arc, burn, chill, tricks, explosion }: Hit<T>): void {
    const { scene } = this;
    const slowed = target.chilled > SLOWED;
    let by = 1;
    if (slowed) {
      by += EFFECT.brittle * this.power(tricks, 'brittle');
      if (explosion) by *= 1 + EFFECT.shatter * this.power(tricks, 'shatter');
    }
    this.extra += damage * (by - 1);
    target.burning += burn;
    target.chilled += chill;
    if (target.burning > 0) target.wild = Math.max(target.wild, this.power(tricks, 'wildfire'));
    const thermal = EFFECT.thermal * this.power(tricks, 'thermal');
    if (thermal > 0 && slowed && target.burning > 0) {
      const all = target.burning;
      target.burning = 0;
      this.extra += all * thermal;
      scene.wound(target, all * (1 + thermal), true);
    }
    scene.hit(target, (damage - arc) * by);
    if (arc === 0) return;
    scene.wound(target, arc * by, false);
    this.leap(target, arc * by, this.jumps + (tricks?.forked ?? 0), EFFECT.jumpReach, tricks, target);
  }

  /** What follows from everything that hit in this step. */
  settle(blasts: readonly Blast[]): void {
    for (const { x, y, radius, damage, fire, tricks } of blasts) {
      const storm = EFFECT.storm * this.power(tricks, 'storm');
      if (storm > 0) this.leap({ x, y }, damage * storm, EFFECT.stormArcs, EFFECT.stormReach, tricks);
      const fuel = fire * EFFECT.napalm * this.power(tricks, 'napalm');
      if (fuel > 0) this.pour(x, y, radius, fuel);
    }
    this.pools = this.pools.filter((pool) => {
      const burnt = (pool.fuel * DT) / EFFECT.napalmSeconds;
      pool.fuel -= burnt;
      for (const target of this.scene.near(pool, pool.radius, Infinity)) {
        target.burning += burnt;
        this.extra += burnt;
      }
      return pool.fuel > POOL_LEAST;
    });
  }

  /** Whoever died passes its fire on, along with the habit of doing so. */
  spread({ x, y, wild }: T, health: number): void {
    if (wild === 0) return;
    const burn = health * Math.min(EFFECT.wildfireMost, EFFECT.wildfire * wild);
    for (const other of this.scene.near({ x, y }, EFFECT.wildfireReach, EFFECT.wildfireTargets)) {
      other.burning += burn;
      other.wild = Math.max(other.wild, wild);
      this.extra += burn;
    }
  }

  private pour(x: number, y: number, radius: number, fuel: number): void {
    const near = this.pools.find((p) => Math.hypot(p.x - x, p.y - y) < POOL_MERGE);
    if (near) {
      near.fuel += fuel;
      return;
    }
    if (this.pools.length >= MOST_POOLS) this.pools.shift();
    this.pools.push({ x, y, radius, fuel });
  }

  /** Lightning from a spot to those nearest to it, and maybe on from there. Nobody is struck twice. */
  private leap(from: Spot, damage: number, count: number, reach: number, tricks: Tricks | undefined, source?: T): void {
    const struck = new Set<T>(source && [source]);
    const plasma = damage * EFFECT.plasma * this.power(tricks, 'plasma');
    const cold = this.power(tricks, 'superconductor');
    const slowed: T[] = [];
    const jump = (at: Spot, most: number, reach: number): number => {
      let jumps = 0;
      for (const target of this.scene.near(at, reach, most + struck.size)) {
        if (jumps === most || struck.has(target)) continue;
        jumps++;
        struck.add(target);
        this.arcs.push({ fromX: at.x, fromY: at.y, toX: target.x, toY: target.y, burns: plasma > 0 });
        if (target.chilled > SLOWED) slowed.push(target);
        target.burning += plasma;
        target.chilled += EFFECT.superChill * cold;
        this.extra += damage + plasma;
        this.scene.wound(target, damage, false);
      }
      return jumps;
    };
    jump(from, count, reach);
    if (cold === 0) return;
    let left = Math.round(EFFECT.superJumps * cold);
    for (let next = slowed.shift(); next && left > 0; next = slowed.shift()) left -= jump(next, 1, EFFECT.jumpReach);
  }
}
