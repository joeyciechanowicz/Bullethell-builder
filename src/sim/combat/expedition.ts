import { BOOST } from '../content/boosts.ts';
import { type BossKind, isBoss } from '../content/bosses.ts';
import { ENEMY_KINDS, type EnemyKind, PLAYER_HEALTH } from '../content/enemies.ts';
import {
  BIGGEST_CROWD, BOSS_LOOT, BOSS_QUIET, CRATE_CHOICES, CRATE_REACH, CRATE_SECONDS, dangerAfter, DROPS, EXIT_REACH, EXIT_SECONDS,
  FIERCER, GUARD_DISTANCE, healthForShares, LAIR_HEIGHT, MAP_SIZE, MODULE_REACH, REHEARSAL, SCRAP_INSTEAD, SCRAP_REACH, ZONE_HEIGHT, ZONES,
} from '../content/expedition.ts';
import { carriedWeight, type Found, type Prize, rollFound, rollLegendary } from '../content/loot.ts';
import type { ModuleId } from '../content/modules.ts';
import { moveSpeed, TICKS_PER_SECOND } from '../content/tuning.ts';
import { buildLoad } from '../pipeline/grid.ts';
import type { ModuleCatalog, Shot, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { type Commands, keepInside, type Loadout } from './arena.ts';
import { Battle, type BattleStep, type Enemy, quietStep } from './battle.ts';
import { type BoostChoice, Boosts } from './boosts.ts';

const DT = 1 / TICKS_PER_SECOND;
const START = { x: MAP_SIZE.width / 2, y: MAP_SIZE.height - 200 };
/** Enemies arrive between these distances, out of sight on a phone. */
const ARRIVAL = { nearest: 620, furthest: 820 };
const LAIR = { x: MAP_SIZE.width / 2, y: LAIR_HEIGHT * 0.45 };
/** How far from its lair a boss shows up. */
const BOSS_SIGHT = 550;
/** Enemies left this far behind give up. */
const FORGOTTEN = 1500;
const GUARD_SPREAD = 170;
/** Between the loot of a crate's guards and whatever else the last one had. */
const LOOT_APART = 24;
/** From where a boss fell to its loot, clear of the way out that opens there. */
const BOSS_LOOT_APART = 130;
/** No crates this close to where you set out, so you have a moment to get going. */
const QUIET_START = 450;
/** Crates and exits keep clear of each other and of the walls. */
const CRATE_MARGIN = 160;
const MOST_ENEMIES = 400;
/** Chilled enough to show, and to count as slowed. */
const SLOWED = 0.5;

export interface Haul {
  scrap: number;
  cores: number;
  modules: Found[];
  legendary: ModuleId | null;
  /** The boss you beat. */
  boss: BossKind | null;
}

interface Spot {
  x: number;
  y: number;
  zone: number;
  /** Seconds spent opening it or waiting at it. */
  progress: number;
}

export interface Crate extends Spot {
  guarded: boolean;
  open: boolean;
}

export type Exit = Spot;

export type Pickup = { x: number; y: number } & ({ kind: 'scrap'; amount: number } | { kind: 'core' } | { kind: 'module'; found: Prize });

/** What an opened crate holds. Nothing moves until you decide. */
export interface Offer {
  choices: BoostChoice[];
  /** What you get for taking none of them. */
  scrap: number;
}

export interface ExpeditionStep extends BattleStep {
  /** Modules picked up. */
  found: Prize[];
}

/** A run through the map: fight, gather, and leave before it is too much. */
export class Expedition extends Battle {
  outcome: 'out there' | 'home' | 'lost' = 'out there';
  readonly haul: Haul = { scrap: 0, cores: 0, modules: [], legendary: null, boss: null };
  readonly crates: Crate[];
  readonly exits: Exit[];
  pickups: Pickup[] = [];
  offer: Offer | null = null;
  /** The module that turns up more often this time. */
  readonly wanted: ModuleId | null;
  /** Who waits at the end. */
  readonly bossKind: BossKind;
  /** Legendaries you have already, which bosses won't give again. */
  private readonly legendaries: readonly ModuleId[];
  deepest = 0;
  readonly boosts: Boosts;

  private readonly worn: number;
  /** Separate from the enemies' randomness, so changing the loot doesn't change the fights. */
  private readonly luck: () => number;
  private arriving = 0;
  /** With the fractions that danger adds, which would otherwise be lost. */
  private scrapFound = 0;
  /** Built up by Static, from 0 to `staticFull`. */
  private charge = 0;
  private shots = 0;
  /** Damage of each strike of a storm that is due. */
  private storms: number[] = [];
  /** The crate each living guard belongs to. The last of them carries its loot. */
  private readonly posts = new Map<Enemy, Crate>();

  constructor(
    loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, wanted: ModuleId | null, seed = 1,
    boss: BossKind = 'hive', rehearse = false, legendaries: readonly ModuleId[] = [],
  ) {
    super(loadout, catalog, suit, projectileLimit, START, MOST_ENEMIES, seed, MAP_SIZE);
    this.wanted = wanted;
    this.bossKind = boss;
    this.legendaries = legendaries;
    this.boosts = new Boosts(loadout);
    this.luck = createRandom(seed ^ 0x5eed);
    this.worn = buildLoad(loadout.gun, catalog).weight + (loadout.shield ? buildLoad(loadout.shield, catalog).weight : 0);
    this.exits = ZONES.map((_, zone) => {
      const side = this.luck() < 0.5 ? 0.2 : 0.8;
      return { x: MAP_SIZE.width * side, y: zoneBottom(zone) - ZONE_HEIGHT * (0.7 + this.luck() * 0.2), zone, progress: 0 };
    });
    this.crates = ZONES.flatMap(({ crates }, zone) =>
      Array.from({ length: crates }, (_, n) => {
        // One in each slice of the zone, so they never bunch up.
        const quiet = zone === 0 ? QUIET_START : 0;
        const slice = (ZONE_HEIGHT - quiet) / crates;
        const y = zoneBottom(zone) - quiet - slice * (n + 0.3 + this.luck() * 0.4);
        const free = MAP_SIZE.width - CRATE_MARGIN * 2;
        let x = CRATE_MARGIN + this.luck() * free;
        const exit = this.exits[zone];
        // Moved to the other side if it would share a spot with the exit.
        if (Math.hypot(x - exit.x, y - exit.y) < CRATE_MARGIN * 2) x = MAP_SIZE.width - exit.x;
        return { x, y, zone, progress: 0, guarded: false, open: false };
      }),
    );
    if (rehearse) this.skipToLair();
  }

  /** 0 for the first zone, where you set out. */
  get zone(): number {
    return zoneAt(this.player.y);
  }

  /** 1 on setting out, then slowly higher. */
  get danger(): number {
    return dangerAfter(this.seconds / 60);
  }

  step(commands: Commands): ExpeditionStep {
    if (this.outcome !== 'out there' || this.offer) {
      return { ...quietStep(), found: [] };
    }
    const result: ExpeditionStep = { ...this.attack(commands, () => this.arrive()), found: [] };
    for (const enemy of result.killed) {
      if (isBoss(enemy.kind)) this.dropFromBoss(enemy);
      else this.drop(enemy);
      this.fall(enemy);
    }
    this.defend(result);
    if (this.health === 0) {
      this.outcome = 'lost';
      return result;
    }
    this.deepest = Math.max(this.deepest, this.zone);
    this.gather(result);
    this.visit();
    return result;
  }

  /** Takes one of the boosts on offer, or the scrap instead. */
  choose(index: number | null): void {
    const { offer, boosts } = this;
    if (!offer) return;
    const choice = index === null ? undefined : offer.choices[index];
    if (!choice) this.addScrap(offer.scrap);
    else if (choice.boost === 'patch-up') this.health = Math.min(PLAYER_HEALTH, this.health + BOOST.patchUp);
    else {
      boosts.take(choice);
      this.gunSpeed = boosts.gunSpeed;
      this.hurtShare = boosts.hurt;
      this.gun.cooling = boosts.cooling;
      this.forecast.recheck();
      this.updateSpeed();
    }
    this.offer = null;
  }

  /** As if you had come all the way, taking boosts at random. */
  private skipToLair(): void {
    this.tick = REHEARSAL.minutes * 60 * TICKS_PER_SECOND;
    for (let i = 0; i < REHEARSAL.crates; i++) {
      this.crates[i].open = this.crates[i].guarded = true;
      this.offer = this.fill(this.crates[i]);
      this.choose(Math.floor(this.luck() * this.offer.choices.length));
    }
    Object.assign(this.player, { x: LAIR.x, y: LAIR_HEIGHT + 200 });
    this.deepest = this.zone;
  }

  private addScrap(amount: number): void {
    this.scrapFound += amount;
    this.haul.scrap = Math.floor(this.scrapFound);
  }

  private take({ module, tier }: Prize): void {
    if (tier === 'legendary') this.haul.legendary = module;
    else this.haul.modules.push({ module, tier });
    this.updateSpeed();
  }

  private updateSpeed(): void {
    this.speed = moveSpeed(this.worn + carriedWeight(this.haul.modules)) * this.boosts.walking;
  }

  protected override release(shot: Shot): void {
    const boosted = this.boosts.shot(shot);
    this.shoot(boosted);
    const twin = this.boosts.twin(boosted);
    // To either side in turn, by which way the shot count goes.
    if (twin) this.shoot(twin, this.gun.totals.shots % 2 ? BOOST.twinAngle : -BOOST.twinAngle);
    this.shots++;
    if (this.boosts.level('storm') > 0 && this.shots % BOOST.stormEvery === 0) this.storms.push(boosted.damage * BOOST.storm);
  }

  protected override weakness(enemy: Enemy): number {
    return enemy.chilled > SLOWED ? 1 + BOOST.brittle * this.boosts.level('brittle') : 1;
  }

  protected override follow(enemy: Enemy, damage: number, result: BattleStep): void {
    const arc = damage * BOOST.arc * this.boosts.level('arc');
    if (arc === 0) return;
    for (const other of this.neighbours(enemy, BOOST.arcReach, BOOST.arcTargets)) this.zap(enemy, other, arc, this.fire(arc), result);
  }

  protected override discharge(result: BattleStep): void {
    const { boosts, storms } = this;
    this.storms = [];
    for (const damage of storms) for (const enemy of this.around(BOOST.stormReach)) this.zap(this.player, enemy, damage, this.fire(damage), result);

    const share = BOOST.static * boosts.level('static');
    if (share === 0) return;
    const near = this.around(BOOST.staticReach);
    this.charge += Math.min(near.length, BOOST.staticMost) * DT;
    if (this.charge < BOOST.staticFull) return;
    this.charge = 0;
    for (const enemy of near) this.zap(this.player, enemy, healthForShares(enemy.kind, enemy.maxHealth) * share, 0, result);
  }

  /** Burn that comes with an arc. */
  private fire(damage: number): number {
    return damage * BOOST.plasma * this.boosts.level('plasma');
  }

  private around(reach: number): Enemy[] {
    const { x, y } = this.player;
    return this.enemies.filter((e) => !e.gone && Math.hypot(e.x - x, e.y - y) - e.radius <= reach);
  }

  /** What boosts do when an enemy dies. */
  private fall({ x, y, kind, maxHealth: most, burning, chilled }: Enemy): void {
    const { boosts } = this;
    const maxHealth = healthForShares(kind, most);
    const shatter = chilled > SLOWED && boosts.level('shatter') > 0 ? BOOST.shatter : 1;
    const blast = maxHealth * BOOST.volatile * boosts.level('volatile') * shatter;
    if (blast > 0) this.projectiles.burst({ damage: blast, burn: 0, chill: 0 }, x, y, BOOST.volatileReach);
    const fire = burning > 0 ? maxHealth * BOOST.wildfire * boosts.level('wildfire') : 0;
    if (fire === 0) return;
    this.enemies
      .map((e) => ({ e, gap: Math.hypot(e.x - x, e.y - y) - e.radius }))
      .filter(({ gap }) => gap <= BOOST.wildfireReach)
      .sort((a, b) => a.gap - b.gap)
      .slice(0, BOOST.wildfireTargets)
      .forEach(({ e }) => (e.burning += fire));
  }

  /** A boss shows up as you come near its lair, and fights while you are in it. */
  private stir(): void {
    const { player, boss, haul, danger } = this;
    if (boss) {
      boss.awake = player.y < LAIR_HEIGHT;
      if (boss.body.y > LAIR_HEIGHT - boss.body.radius) boss.body.y = LAIR_HEIGHT - boss.body.radius;
    } else if (!haul.boss && player.y < LAIR_HEIGHT + BOSS_SIGHT) {
      this.addBoss(this.bossKind, { ...LAIR }, ZONES[ZONES.length - 1].toughness * danger);
    }
  }

  private arrive(): void {
    const { player } = this;
    this.stir();
    this.enemies = this.enemies.filter((e) => {
      if (Math.hypot(e.x - player.x, e.y - player.y) < FORGOTTEN) return true;
      if (e === this.boss?.body) this.boss = null;
      const crate = this.posts.get(e);
      this.posts.delete(e);
      // With nobody left to beat for its loot, a fresh set waits for you to come back.
      if (crate && !this.isGuarded(crate)) crate.guarded = false;
      return false;
    });
    const zone = ZONES[this.zone];
    const { danger } = this;
    this.fierceness = 1 + (danger - 1) * FIERCER;
    const quiet = this.boss?.awake ? BOSS_QUIET : 1;
    this.arriving += zone.rate * danger * quiet * DT;
    const most = zone.most * Math.min(BIGGEST_CROWD, danger) * quiet;
    while (this.arriving >= 1) {
      this.arriving--;
      if (this.enemies.length < most) this.add(this.pickKind(), this.nearby(), zone.toughness * danger);
    }
    for (const crate of this.crates) {
      if (crate.guarded || Math.hypot(crate.x - player.x, crate.y - player.y) > GUARD_DISTANCE) continue;
      crate.guarded = true;
      const { guards, toughness } = ZONES[crate.zone];
      for (const kind of guards) {
        if (this.enemies.length >= MOST_ENEMIES) break;
        const angle = this.random() * Math.PI * 2;
        const out = GUARD_SPREAD * Math.sqrt(this.random());
        const guard = this.add(kind, { x: crate.x + Math.cos(angle) * out, y: crate.y + Math.sin(angle) * out }, toughness * danger);
        this.posts.set(guard, crate);
      }
    }
  }

  private isGuarded(crate: Crate): boolean {
    return [...this.posts.values()].includes(crate);
  }

  private pickKind(): EnemyKind {
    const { enemies } = ZONES[this.zone];
    let roll = this.random();
    for (const kind of ENEMY_KINDS) {
      roll -= enemies[kind];
      if (roll < 0) return kind;
    }
    return 'swarmer';
  }

  /** Somewhere out of sight but inside the map. */
  private nearby(): { x: number; y: number } {
    const { player, size } = this;
    for (;;) {
      const angle = this.random() * Math.PI * 2;
      const out = ARRIVAL.nearest + this.random() * (ARRIVAL.furthest - ARRIVAL.nearest);
      const at = { x: player.x + Math.cos(angle) * out, y: player.y + Math.sin(angle) * out };
      if (at.x > 0 && at.y > 0 && at.x < size.width && at.y < size.height) return at;
    }
  }

  /** Loot all around, and a way out where it fell. */
  private dropFromBoss({ x, y }: Enemy): void {
    const { danger } = this;
    const zone = ZONES.length - 1;
    this.haul.boss = this.bossKind;
    this.exits.push({ x, y, zone, progress: 0 });
    const { scrap, cores, modules } = BOSS_LOOT;
    const legendary = rollLegendary(this.legendaries, this.luck);
    const count = 1 + cores + modules.length + (legendary ? 1 : 0);
    let placed = 0;
    const place = () => {
      const angle = (placed++ / count) * Math.PI * 2;
      const at = { x: x + Math.cos(angle) * BOSS_LOOT_APART, y: y + Math.sin(angle) * BOSS_LOOT_APART };
      keepInside(at, MODULE_REACH, this.size);
      return at;
    };
    if (legendary) this.pickups.push({ ...place(), kind: 'module', found: { module: legendary, tier: 'legendary' } });
    this.pickups.push({ ...place(), kind: 'scrap', amount: scrap * ZONES[zone].scrap * danger });
    for (let i = 0; i < cores; i++) this.pickups.push({ ...place(), kind: 'core' });
    for (const tier of modules) {
      const found = rollFound(zone, this.wanted, this.luck, danger);
      // At least this good.
      this.pickups.push({ ...place(), kind: 'module', found: found.tier === 'epic' ? found : { ...found, tier } });
    }
  }

  private drop(enemy: Enemy): void {
    const { x, y } = enemy;
    const kind = enemy.kind as EnemyKind;
    const { danger } = this;
    const zone = zoneAt(y);
    const { scrap, module } = DROPS[kind];
    this.pickups.push({ x, y, kind: 'scrap', amount: scrap * ZONES[zone].scrap * danger });
    // Beside the scrap, so you can take one and leave the other.
    if (this.luck() < module) this.pickups.push({ x, y, kind: 'module', found: rollFound(zone, this.wanted, this.luck, danger) });

    const crate = this.posts.get(enemy);
    this.posts.delete(enemy);
    if (!crate || this.isGuarded(crate)) return;
    const at = { x: x + LOOT_APART, y };
    this.pickups.push({ ...at, kind: 'module', found: rollFound(crate.zone, this.wanted, this.luck, danger) });
    if (this.luck() < ZONES[crate.zone].core) this.pickups.push({ x, y, kind: 'core' });
  }

  private gather(result: ExpeditionStep): void {
    const { player, speed } = this;
    this.pickups = this.pickups.filter((p) => {
      const dx = player.x - p.x;
      const dy = player.y - p.y;
      const distance = Math.hypot(dx, dy);
      if (p.kind === 'module') {
        if (distance > MODULE_REACH) return true;
        this.take(p.found);
        result.found.push(p.found);
        return false;
      }
      if (distance > SCRAP_REACH) return true;
      const pull = (speed + 260) * DT;
      if (distance <= pull + 12) {
        if (p.kind === 'scrap') this.addScrap(p.amount);
        else this.haul.cores++;
        return false;
      }
      p.x += (dx / distance) * pull;
      p.y += (dy / distance) * pull;
      return true;
    });
  }

  /** Opens crates and leaves through exits, for as long as you stay beside them. */
  private visit(): void {
    const { player } = this;
    const stay = (spot: Spot, reach: number, seconds: number): boolean => {
      const near = Math.hypot(spot.x - player.x, spot.y - player.y) <= reach;
      spot.progress = near ? Math.min(seconds, spot.progress + DT) : Math.max(0, spot.progress - DT * 2);
      return spot.progress >= seconds;
    };
    for (const crate of this.crates) {
      if (crate.open || !stay(crate, CRATE_REACH, CRATE_SECONDS)) continue;
      crate.open = true;
      this.offer = this.fill(crate);
      return;
    }
    for (const exit of this.exits) if (stay(exit, EXIT_REACH, EXIT_SECONDS)) this.outcome = 'home';
  }

  private fill({ zone }: Crate): Offer {
    const heat = Math.max(0, ...this.gun.status().map((m) => m.temperature));
    const now = { health: this.health, mostHealth: PLAYER_HEALTH, heat };
    return {
      choices: this.boosts.offer(CRATE_CHOICES, zone, now, this.luck),
      scrap: Math.round(SCRAP_INSTEAD * ZONES[zone].scrap * this.danger),
    };
  }
}

function zoneBottom(zone: number): number {
  return MAP_SIZE.height - zone * ZONE_HEIGHT;
}

export function zoneAt(y: number): number {
  return Math.max(0, Math.min(ZONES.length - 1, Math.floor((MAP_SIZE.height - y) / ZONE_HEIGHT)));
}
