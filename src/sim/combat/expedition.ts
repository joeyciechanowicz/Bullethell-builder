import { BOOST } from '../content/boosts.ts';
import { type BossKind, isBoss } from '../content/bosses.ts';
import { ENEMY_KINDS, type EnemyKind, PLAYER_HEALTH } from '../content/enemies.ts';
import {
  BELT, BIGGEST_CROWD, BOSS_QUIET, CART, CHANNEL, CRATE_CHOICES, CRATE_REACH, CRATE_SECONDS, dangerAfter, DROPS, EXIT_REACH, EXIT_SECONDS,
  DARK, FIERCER, GUARD_DISTANCE, healthForShares, ICE, LAIR_HEIGHT, MODULE_REACH, PULSE, REHEARSAL, SCRAP_INSTEAD, SCRAP_REACH, VALVE, VENT, WRECK,
} from '../content/expedition.ts';
import { atThreat, harshness, type LevelDef, type LevelId, LEVELS } from '../content/levels.ts';
import { carriedWeight, type Found, type Prize, rollFound, rollLegendary } from '../content/loot.ts';
import type { ModuleId } from '../content/modules.ts';
import { moveSpeed, PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import { buildLoad } from '../pipeline/grid.ts';
import type { ModuleCatalog, Shot, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { type Commands, FIRM, type Footing, keepApart, keepInside, type Loadout } from './arena.ts';
import { Battle, type BattleStep, type Enemy, quietStep } from './battle.ts';
import { type BoostChoice, Boosts } from './boosts.ts';

const DT = 1 / TICKS_PER_SECOND;
/** How far from the bottom of the map you set out. */
const START = 200;
/** Enemies arrive between these distances, out of sight on a phone. */
const ARRIVAL = { nearest: 620, furthest: 820 };
const LAIR_MIDDLE = LAIR_HEIGHT * 0.45;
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
/** Nests and valves keep this far from those, so neither is in the way of the other. */
const LOCK_MARGIN = 330;
/** Vents and channels never reach anywhere you have to wait. */
const CLEAR = 25;
/** Snow that lies around for no reason, in each stretch. */
const SNOW = { count: 7, smallest: 80, biggest: 150 };
const MOST_ENEMIES = 400;
/** Chilled enough to show, and to count as slowed. */
const SLOWED = 0.5;

export interface Haul {
  /** Where it is from, and how hard that was. */
  level: LevelId;
  threat: number;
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

export interface Valve extends Spot {
  open: boolean;
}

export interface Vent {
  x: number;
  y: number;
  /** Seconds until it next shows that it will erupt. */
  left: number;
}

/** A molten band across the whole map, around `y`. */
export interface Channel {
  y: number;
  /** Where it is in its turn, in seconds. */
  clock: number;
}

/** A belt across the whole map, around `y`. */
export interface Belt {
  y: number;
  /** 1 if it runs to the right, -1 to the left. */
  way: number;
  /** Seconds until its press comes down again. */
  left: number;
}

/** Charges along a line, once it has shown where. */
export interface Cart {
  x: number;
  y: number;
  angle: number;
  /** Seconds until it sets off. */
  aim: number;
  /** How far it still has to go. */
  way: number;
  /** Everyone it has run into already. */
  struck: Set<object>;
}

/** Runs down the map with one gap in it, `x` being the middle of that. */
export interface Wave {
  x: number;
  y: number;
  /** How far it still has to go. */
  way: number;
  struck: Set<object>;
}

export interface Snow {
  x: number;
  y: number;
  radius: number;
}

const SLIPPERY: Readonly<Footing> = { grip: ICE.grip * DT, speed: ICE.speed };

/** How a channel is doing: safe, about to flare up, or hot. */
export type ChannelState = 'safe' | 'warning' | 'hot';
export const channelState = ({ clock }: Channel): ChannelState =>
  clock < CHANNEL.safe - CHANNEL.warning ? 'safe' : clock < CHANNEL.safe ? 'warning' : 'hot';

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

export interface Trip {
  level: LevelId;
  /** From 1, without end. */
  threat?: number;
  seed?: number;
  /** Starts just before the boss, with the boosts of a whole run. */
  rehearse?: boolean;
  /** Legendaries you have already, which bosses won't give again. */
  legendaries?: readonly ModuleId[];
}

/** A run through a level: fight, gather, and leave before it is too much. */
export class Expedition extends Battle {
  outcome: 'out there' | 'home' | 'lost' = 'out there';
  readonly haul: Haul;
  readonly level: LevelDef;
  readonly crates: Crate[];
  readonly exits: Exit[];
  pickups: Pickup[] = [];
  offer: Offer | null = null;
  /** Legendaries you have already, which bosses won't give again. */
  private readonly legendaries: readonly ModuleId[];
  deepest = 0;
  readonly boosts: Boosts;

  /** Nests that keep the lair shut. */
  private readonly nests: Enemy[] = [];
  /** These keep it shut as well, until you have opened them. */
  readonly valves: Valve[] = [];
  readonly vents: Vent[] = [];
  readonly channels: Channel[] = [];
  readonly belts: Belt[] = [];
  carts: Cart[] = [];
  private nextCart = CART.seconds;
  /** Where ice is covered. */
  readonly snow: Snow[] = [];
  waves: Wave[] = [];
  private nextWave = PULSE.seconds;
  /** Seconds until a hot channel can hurt you again. */
  private scorched = 0;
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
    loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number,
    { level: id, threat = 1, seed = 1, rehearse = false, legendaries = [] }: Trip,
  ) {
    const level = atThreat(LEVELS[id], threat);
    const size = { width: level.width, height: level.length * level.stretches.length + LAIR_HEIGHT };
    super(loadout, catalog, suit, projectileLimit, { x: size.width / 2, y: size.height - START }, MOST_ENEMIES, seed, size);
    this.level = level;
    this.haul = { level: id, threat, scrap: 0, cores: 0, modules: [], legendary: null, boss: null };
    if (level.dark) this.sight = DARK.sight;
    this.legendaries = legendaries;
    this.boosts = new Boosts(loadout);
    this.luck = createRandom(seed ^ 0x5eed);
    this.worn = buildLoad(loadout.gun, catalog).weight + (loadout.shield ? buildLoad(loadout.shield, catalog).weight : 0);
    this.exits = level.stretches.map((_, zone) => {
      const side = this.luck() < 0.5 ? 0.2 : 0.8;
      return { x: size.width * side, y: this.zoneBottom(zone) - level.length * (0.7 + this.luck() * 0.2), zone, progress: 0 };
    });
    this.crates = level.stretches.flatMap(({ crates }, zone) =>
      Array.from({ length: crates }, (_, n) => {
        // One in each slice of the zone, so they never bunch up.
        const quiet = zone === 0 ? QUIET_START : 0;
        const slice = (level.length - quiet) / crates;
        const y = this.zoneBottom(zone) - quiet - slice * (n + 0.3 + this.luck() * 0.4);
        const free = size.width - CRATE_MARGIN * 2;
        let x = CRATE_MARGIN + this.luck() * free;
        const exit = this.exits[zone];
        // Moved to the other side if it would share a spot with the exit.
        if (Math.hypot(x - exit.x, y - exit.y) < CRATE_MARGIN * 2) x = size.width - exit.x;
        return { x, y, zone, progress: 0, guarded: false, open: false };
      }),
    );
    if (level.lock && !rehearse) {
      level.stretches.forEach(({ toughness }, zone) => {
        const at = this.lockSpot(zone);
        if (level.lock === 'nests') this.nests.push(this.add('nest', at, toughness));
        else this.valves.push({ ...at, zone, progress: 0, open: false });
      });
    }
    this.layHazards();
    this.gun.cooling = this.cooling;
    if (rehearse) this.skipToLair();
  }

  /** 0 for the first zone, where you set out. */
  get zone(): number {
    return this.zoneAt(this.player.y);
  }

  zoneAt(y: number): number {
    const { level, size } = this;
    return Math.max(0, Math.min(level.stretches.length - 1, Math.floor((size.height - y) / level.length)));
  }

  private zoneBottom(zone: number): number {
    return this.size.height - zone * this.level.length;
  }

  /** Nests still to be destroyed before the lair opens. */
  get nestsLeft(): readonly Enemy[] {
    return this.nests.filter((nest) => !nest.gone);
  }

  get valvesLeft(): readonly Valve[] {
    return this.valves.filter((valve) => !valve.open);
  }

  get lairShut(): boolean {
    return this.nestsLeft.length > 0 || this.valvesLeft.length > 0;
  }

  /** The valve you are turning, if any. */
  get turning(): Valve | undefined {
    const { x, y } = this.player;
    return this.valves.find((v) => !v.open && Math.hypot(v.x - x, v.y - y) <= VALVE.reach);
  }

  private get cooling(): number {
    return this.boosts.cooling * (this.level.cooling ?? 1);
  }

  /** Everything that lies around, spread along each stretch and never where you have to wait for something. */
  private layHazards(): void {
    const { level, size, luck, vents, channels, belts } = this;
    const waits = [
      ...this.crates.map((s) => ({ ...s, reach: CRATE_REACH })),
      ...this.exits.map((s) => ({ ...s, reach: EXIT_REACH })),
    ];
    if (level.ice) for (const { x, y, reach } of waits) this.snow.push({ x, y, radius: reach + ICE.snow });
    level.stretches.forEach((_, zone) => {
      const lay = (count: number, clear: (at: { x: number; y: number }) => boolean, put: (at: { x: number; y: number }) => void) => {
        const quiet = zone === 0 ? QUIET_START : 0;
        const slice = (level.length - quiet) / count;
        for (let n = 0; n < count; n++) {
          for (let tries = 0; tries < 30; tries++) {
            const at = { x: VENT.radius + luck() * (size.width - VENT.radius * 2), y: this.zoneBottom(zone) - quiet - slice * (n + 0.1 + luck() * 0.8) };
            if (!clear(at)) continue;
            put(at);
            break;
          }
        }
      };
      if (level.ice) lay(SNOW.count, () => true, (at) => this.snow.push({ ...at, radius: SNOW.smallest + luck() * (SNOW.biggest - SNOW.smallest) }));
      lay(level.vents ?? 0, ({ x, y }) => waits.every((s) => Math.hypot(s.x - x, s.y - y) > s.reach + VENT.radius + CLEAR), (at) => vents.push({ ...at, left: luck() * VENT.seconds }));
      const band = (height: number, all: readonly { y: number }[]) => ({ y }: { y: number }) =>
        all.every((b) => Math.abs(b.y - y) > height * 2.2) && y > LAIR_HEIGHT + height && waits.every((s) => Math.abs(s.y - y) > s.reach + height / 2 + CLEAR);
      lay(level.channels ?? 0, band(CHANNEL.height, channels), ({ y }) => channels.push({ y, clock: luck() * (CHANNEL.safe + CHANNEL.hot) }));
      lay(level.belts ?? 0, band(BELT.height, belts), ({ y }) => belts.push({ y, way: luck() < 0.5 ? 1 : -1, left: luck() * BELT.seconds }));
      let radius = 0;
      const roomy = (at: { x: number; y: number }) => {
        radius = WRECK.smallest + luck() * (WRECK.biggest - WRECK.smallest);
        const apart = (s: { x: number; y: number }, gap: number) => Math.hypot(s.x - at.x, s.y - at.y) > radius + gap;
        // Never so close together that a brute can't get through.
        return at.y > LAIR_HEIGHT + 200 && waits.every((s) => apart(s, s.reach + CLEAR)) && this.wrecks.every((w) => apart(w, w.radius + 90));
      };
      lay(level.wrecks ?? 0, roomy, (at) => this.wrecks.push({ ...at, radius, dropped: false }));
    });
  }

  /** Belts carry everything on them, and presses come down at their ends. */
  private runBelts(): void {
    const { player, size, enemies, pickups } = this;
    for (const belt of this.belts) {
      if (Math.abs(belt.y - player.y) > BELT.sight) continue;
      const on = ({ y }: { y: number }) => Math.abs(y - belt.y) < BELT.height / 2;
      const step = belt.way * BELT.speed * DT;
      for (const body of [player, ...enemies]) {
        if (!on(body)) continue;
        body.x += step;
        keepInside(body, PLAYER_RADIUS, size);
      }
      const end = belt.way > 0 ? size.width - BELT.loot : BELT.loot;
      for (const p of pickups) if (on(p) && (end - p.x) * belt.way > 0) p.x += Math.min(Math.abs(end - p.x), BELT.speed * DT) * belt.way;
      belt.left -= DT;
      if (belt.left > 0) continue;
      belt.left += BELT.seconds;
      const { radius, fuse, damage, share, press } = BELT;
      this.marks.push({ x: belt.way > 0 ? size.width - press : press, y: belt.y, radius, fuse, left: fuse, damage: damage * this.fierceness, share });
    }
  }

  protected override footing({ x, y }: { x: number; y: number }): Readonly<Footing> {
    if (!this.level.ice || this.snow.some((s) => Math.hypot(s.x - x, s.y - y) < s.radius)) return FIRM;
    return SLIPPERY;
  }

  /** Whether you are opening a crate or about to leave. */
  private get waiting(): boolean {
    return [...this.crates, ...this.exits].some((s) => s.progress > 0 && !('open' in s && s.open));
  }

  /** Nothing else is sent at you while you wait, or once the boss has come. */
  private get busy(): boolean {
    return this.waiting || this.boss !== null || this.player.y <= LAIR_HEIGHT;
  }

  /** Every so often a wave comes down the map, with a gap not far from you. */
  private runWaves(result: BattleStep): void {
    if (!this.level.pulse) return;
    const { player, size } = this;
    this.nextWave -= DT;
    if (this.nextWave <= 0 && !this.busy) {
      this.nextWave = PULSE.seconds;
      const edge = PULSE.gap / 2 + 20;
      const x = Math.max(edge, Math.min(size.width - edge, player.x + (this.random() * 2 - 1) * PULSE.stray));
      this.waves.push({ x, y: player.y - PULSE.from, way: PULSE.way, struck: new Set() });
    }
    this.waves = this.waves.filter((wave) => {
      wave.y += PULSE.speed * DT;
      wave.way -= PULSE.speed * DT;
      const hits = (body: { x: number; y: number }, radius: number) => {
        if (wave.struck.has(body) || Math.abs(body.y - wave.y) > PULSE.height / 2 + radius) return false;
        // The edges of the gap are kind, to you and to them.
        if (Math.abs(body.x - wave.x) < PULSE.gap / 2) return false;
        wave.struck.add(body);
        return true;
      };
      if (hits(player, 0) && !this.waiting) this.shield.hit(PULSE.damage * this.fierceness);
      for (const enemy of this.enemies) {
        if (!enemy.gone && !isBoss(enemy.kind) && hits(enemy, 0)) this.wound(enemy, enemy.maxHealth * PULSE.share, false, result);
      }
      return wave.way > 0 && wave.y < size.height;
    });
  }

  /** Sends a cart at you every so often, but never while you are waiting for something. */
  private runCarts(result: BattleStep): void {
    if (!this.level.carts) return;
    const { player } = this;
    this.nextCart -= DT;
    if (this.nextCart <= 0 && !this.busy) {
      this.nextCart = CART.seconds;
      const angle = this.random() * Math.PI * 2;
      this.carts.push({ x: player.x - Math.cos(angle) * CART.from, y: player.y - Math.sin(angle) * CART.from, angle, aim: CART.aim, way: CART.way, struck: new Set() });
    }
    this.carts = this.carts.filter((cart) => {
      if (cart.aim > 0) {
        cart.aim -= DT;
        return true;
      }
      cart.x += Math.cos(cart.angle) * CART.speed * DT;
      cart.y += Math.sin(cart.angle) * CART.speed * DT;
      cart.way -= CART.speed * DT;
      const hits = (body: { x: number; y: number }, radius: number) => {
        if (cart.struck.has(body) || Math.hypot(body.x - cart.x, body.y - cart.y) > CART.radius + radius) return false;
        cart.struck.add(body);
        return true;
      };
      if (hits(player, PLAYER_RADIUS)) this.shield.hit(CART.damage * this.fierceness);
      for (const enemy of this.enemies) {
        if (!enemy.gone && hits(enemy, enemy.radius)) this.wound(enemy, healthForShares(enemy.kind, enemy.maxHealth) * CART.share, false, result);
      }
      return cart.way > 0;
    });
  }

  /** Vents near you go off in turn, and hot channels burn whoever is in them. */
  private stoke(): void {
    const { player, vents, channels, enemies } = this;
    for (const vent of vents) {
      vent.left -= DT;
      if (vent.left > 0) continue;
      vent.left += VENT.seconds;
      if (Math.abs(vent.y - player.y) > VENT.sight) continue;
      const { radius, fuse, damage, share } = VENT;
      this.marks.push({ x: vent.x, y: vent.y, radius, fuse, left: fuse, damage: damage * this.fierceness, share });
    }
    this.scorched = Math.max(0, this.scorched - DT);
    for (const channel of channels) {
      channel.clock = (channel.clock + DT) % (CHANNEL.safe + CHANNEL.hot);
      if (channelState(channel) !== 'hot') continue;
      const within = ({ y }: { y: number }) => Math.abs(y - channel.y) < CHANNEL.height / 2;
      for (const enemy of enemies) if (within(enemy)) enemy.burning += healthForShares(enemy.kind, enemy.maxHealth) * CHANNEL.burn * DT;
      if (!within(player) || this.scorched > 0) continue;
      this.scorched = CHANNEL.every;
      this.shield.hit(CHANNEL.damage * this.fierceness);
    }
  }

  /** Somewhere in the middle of a stretch, clear of its crates and its exit. */
  private lockSpot(zone: number): { x: number; y: number } {
    const { level, size, crates, exits, luck } = this;
    let best = { x: 0, y: 0, room: -1 };
    for (let i = 0; i < 40 && best.room < LOCK_MARGIN; i++) {
      const x = CRATE_MARGIN + luck() * (size.width - CRATE_MARGIN * 2);
      const y = this.zoneBottom(zone) - level.length * (0.35 + luck() * 0.5);
      const room = Math.min(...[...crates, ...exits].map((s) => Math.hypot(s.x - x, s.y - y)));
      if (room > best.room) best = { x, y, room };
    }
    return { x: best.x, y: best.y };
  }

  private get last() {
    return this.level.stretches[this.level.stretches.length - 1];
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
      this.gun.cooling = this.cooling;
      this.forecast.recheck();
      this.updateSpeed();
    }
    this.offer = null;
  }

  /** As if you had come all the way, taking boosts at random. */
  private skipToLair(): void {
    this.tick = REHEARSAL.minutes * 60 * TICKS_PER_SECOND;
    for (let i = 0; i < Math.min(REHEARSAL.crates, this.crates.length); i++) {
      this.crates[i].open = this.crates[i].guarded = true;
      this.offer = this.fill(this.crates[i]);
      this.choose(Math.floor(this.luck() * this.offer.choices.length));
    }
    Object.assign(this.player, { x: this.size.width / 2, y: LAIR_HEIGHT + 200 });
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
    this.runCarts(result);
    this.runWaves(result);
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
    if (this.lairShut) {
      player.y = Math.max(player.y, LAIR_HEIGHT + PLAYER_RADIUS);
      return;
    }
    if (boss) {
      boss.awake = player.y < LAIR_HEIGHT;
      if (boss.body.y > LAIR_HEIGHT - boss.body.radius) boss.body.y = LAIR_HEIGHT - boss.body.radius;
    } else if (!haul.boss && player.y < LAIR_HEIGHT + BOSS_SIGHT) {
      this.addBoss(this.level.boss, { x: this.size.width / 2, y: LAIR_MIDDLE }, this.last.toughness * danger);
    }
  }

  private arrive(): void {
    const { player } = this;
    this.stir();
    this.stoke();
    this.runBelts();
    this.enemies = this.enemies.filter((e) => {
      if (Math.hypot(e.x - player.x, e.y - player.y) < FORGOTTEN || this.nests.includes(e)) return true;
      if (e === this.boss?.body) this.boss = null;
      const crate = this.posts.get(e);
      this.posts.delete(e);
      // With nobody left to beat for its loot, a fresh set waits for you to come back.
      if (crate && !this.isGuarded(crate)) crate.guarded = false;
      return false;
    });
    const zone = this.level.stretches[this.zone];
    const { danger } = this;
    this.fierceness = (1 + (danger - 1) * FIERCER) * harshness(this.haul.threat);
    const quiet = this.boss?.awake ? BOSS_QUIET : 1;
    const { turning } = this;
    this.arriving += zone.rate * danger * quiet * (turning ? VALVE.rate : 1) * DT;
    const most = zone.most * Math.min(BIGGEST_CROWD, danger) * quiet * (turning ? VALVE.most : 1);
    while (this.arriving >= 1) {
      this.arriving--;
      if (this.enemies.length < most) this.add(this.pickKind(), this.nearby(), zone.toughness * danger);
    }
    for (const crate of this.crates) {
      if (crate.guarded || Math.hypot(crate.x - player.x, crate.y - player.y) > GUARD_DISTANCE) continue;
      crate.guarded = true;
      const { guards, toughness } = this.level.stretches[crate.zone];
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
    const { enemies } = this.level.stretches[this.zone];
    let roll = this.random();
    for (const kind of ENEMY_KINDS) {
      roll -= enemies[kind] ?? 0;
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
    const { last } = this;
    const zone = this.level.stretches.length - 1;
    this.haul.boss = this.level.boss;
    this.exits.push({ x, y, zone, progress: 0 });
    const { scrap, cores, modules } = this.level.bossLoot;
    const legendary = rollLegendary(this.level.boss, this.legendaries, this.luck, this.haul.threat);
    const count = 1 + cores + modules.length + (legendary ? 1 : 0);
    let placed = 0;
    const place = () => {
      const angle = (placed++ / count) * Math.PI * 2;
      const at = { x: x + Math.cos(angle) * BOSS_LOOT_APART, y: y + Math.sin(angle) * BOSS_LOOT_APART };
      keepInside(at, MODULE_REACH, this.size);
      return at;
    };
    if (legendary) this.pickups.push({ ...place(), kind: 'module', found: { module: legendary, tier: 'legendary' } });
    this.pickups.push({ ...place(), kind: 'scrap', amount: scrap * last.scrap * danger });
    for (let i = 0; i < cores; i++) this.pickups.push({ ...place(), kind: 'core' });
    for (const tier of modules) {
      const found = rollFound(last, this.luck, danger);
      // At least this good.
      this.pickups.push({ ...place(), kind: 'module', found: found.tier === 'epic' ? found : { ...found, tier } });
    }
  }

  private drop(enemy: Enemy): void {
    const { x, y } = enemy;
    const kind = enemy.kind as EnemyKind;
    const { danger } = this;
    const stretch = this.level.stretches[this.zoneAt(y)];
    const { scrap, module } = DROPS[kind];
    this.pickups.push({ x, y, kind: 'scrap', amount: scrap * stretch.scrap * danger });
    // Beside the scrap, so you can take one and leave the other.
    if (this.luck() < module) this.pickups.push({ x, y, kind: 'module', found: rollFound(stretch, this.luck, danger) });

    const crate = this.posts.get(enemy);
    this.posts.delete(enemy);
    if (!crate || this.isGuarded(crate)) return;
    const at = { x: x + LOOT_APART, y };
    // Never inside a wreck.
    for (const w of this.projectiles.walls) keepApart(at, w, w.radius);
    const post = this.level.stretches[crate.zone];
    this.pickups.push({ ...at, kind: 'module', found: rollFound(post, this.luck, danger) });
    if (this.luck() < post.core) this.pickups.push({ x, y, kind: 'core' });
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
    const { turning } = this;
    for (const valve of this.valvesLeft) {
      valve.progress = valve === turning ? valve.progress + DT : Math.max(0, valve.progress - VALVE.slip * DT);
      if (valve.progress < VALVE.seconds) continue;
      valve.open = true;
      this.marks.push({ x: valve.x, y: valve.y, radius: VALVE.steam.radius, share: VALVE.steam.share, damage: 0, fuse: DT, left: DT });
    }
    for (const exit of this.exits) if (stay(exit, EXIT_REACH, EXIT_SECONDS)) this.outcome = 'home';
  }

  private fill({ zone }: Crate): Offer {
    const heat = Math.max(0, ...this.gun.status().map((m) => m.temperature));
    const now = { health: this.health, mostHealth: PLAYER_HEALTH, heat };
    return {
      choices: this.boosts.offer(CRATE_CHOICES, zone, now, this.luck),
      scrap: Math.round(SCRAP_INSTEAD * this.level.stretches[zone].scrap * this.danger),
    };
  }
}
