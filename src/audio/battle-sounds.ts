import type { Arena, StepResult } from '../sim/combat/arena.ts';
import { Battle, type BattleStep } from '../sim/combat/battle.ts';
import { Expedition, type ExpeditionStep, type Pickup } from '../sim/combat/expedition.ts';
import { isBoss } from '../sim/content/bosses.ts';
import { TICKS_PER_SECOND } from '../sim/content/tuning.ts';
import type { Play } from './player.ts';

/** Enemies at least this large go down with a crunch. */
const HEAVY = 20;
/** Kills this many seconds apart belong together, and each sounds a little higher. */
const STREAK = 0.7;
const HIGHEST_STREAK = 12;
/** Guns that fire this slowly, in seconds, are heard at full volume. Faster ones get quieter. */
const SLOW_GUN = 0.45;
/** Damage of a shot that sounds at its natural pitch. */
const USUAL_SHOT = 12;
/** What a boss leaves shows once it has blown up. */
const REVEALED = 1.15;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
/** So that no two sound quite the same. */
const vary = (pitch: number) => pitch * (0.96 + Math.random() * 0.08);

/** Turns what happens in a fight into sounds. Give it every step. */
export class BattleSounds {
  private readonly arena: Arena;
  private readonly play: Play;
  private time = 0;
  private heardAt = -1;
  private fired = 0;
  private lastShot = -1;
  private lastKill = -1;
  private streak = 0;
  private awake = false;
  private over = false;
  private scrap = 0;
  private cores = 0;
  private readonly known = new WeakSet<Pickup>();

  constructor(arena: Arena, play: Play) {
    this.arena = arena;
    this.play = play;
    if (!(arena instanceof Expedition)) return;
    this.scrap = arena.haul.scrap;
    this.cores = arena.haul.cores;
  }

  hear(result: StepResult): void {
    const { arena, play } = this;
    // Nothing new once it is over, though its last moment stays as it was.
    if (arena instanceof Battle && arena.seconds === this.heardAt) return;
    if (arena instanceof Battle) this.heardAt = arena.seconds;
    this.time += 1 / TICKS_PER_SECOND;
    if (result.fired) this.hearShot();
    if (result.damage.some((d) => !d.burn)) play('hit', { pitch: vary(1) });
    const blast = Math.max(0, ...arena.projectiles.blasts.map((b) => b.radius));
    if (blast > 0) play('blast', { volume: clamp(blast / 110, 0.35, 1), pitch: vary(clamp(95 / blast, 0.7, 1.7)) });
    if (arena.effects.arcs.length > 0) play('zap', { pitch: vary(1) });
    if (arena instanceof Battle) this.hearBattle(arena, result as BattleStep);
    if (arena instanceof Expedition) this.hearExpedition(arena, result as ExpeditionStep);
  }

  /** Hard hitting shots sound deep, and fast guns stay out of the way. */
  private hearShot(): void {
    const { damageFired, burnFired } = this.arena.gun.totals;
    const damage = damageFired + burnFired - this.fired;
    const since = this.lastShot < 0 ? SLOW_GUN : this.time - this.lastShot;
    this.fired = damageFired + burnFired;
    this.lastShot = this.time;
    this.play('shot', {
      volume: 0.45 + 0.55 * Math.min(1, since / SLOW_GUN),
      pitch: vary(clamp((USUAL_SHOT / Math.max(1, damage)) ** 0.22, 0.55, 1.5)),
    });
  }

  private hearBattle(battle: Battle, { killed, hurt, landed, pulses, blows }: BattleStep): void {
    const { play } = this;
    for (const { kind, radius } of killed) {
      if (isBoss(kind)) {
        play('boss down');
        continue;
      }
      this.streak = this.time - this.lastKill < STREAK ? Math.min(HIGHEST_STREAK, this.streak + 1) : 0;
      this.lastKill = this.time;
      if (radius >= HEAVY) play('crunch', { pitch: vary(1) });
      else play('pop', { pitch: vary(clamp(12 / radius, 0.7, 1.3) * 2 ** (this.streak / 24)) });
    }
    if (landed.length > 0) play('slam', { pitch: vary(1) });
    if (pulses.length > 0) play('blast', { volume: 0.5, pitch: 1.5 });
    for (const { ailment } of blows) {
      play('blow', { pitch: vary(1) });
      if (ailment && battle.ailments.has(ailment)) play(ailment);
    }
    if (battle.shield.caught) play('shield', { pitch: vary(1) });
    if (hurt > 1) play('hurt', { volume: clamp(hurt / 15, 0.4, 1), pitch: vary(1) });
    if (battle.boss?.awake && !this.awake) play('roar');
    this.awake = battle.boss?.awake ?? false;
    if (battle.health === 0 && !this.over) {
      this.over = true;
      play('fall');
    }
  }

  private hearExpedition(run: Expedition, { found, killed }: ExpeditionStep): void {
    const { play } = this;
    if (run.haul.scrap > this.scrap) play('scrap', { pitch: vary(1) });
    if (run.haul.cores > this.cores) play('core');
    this.scrap = run.haul.scrap;
    this.cores = run.haul.cores;
    for (const { tier } of found) play(tier);
    if (killed.length > 0) {
      const delay = killed.some((e) => isBoss(e.kind)) ? REVEALED : 0;
      for (const p of run.pickups) {
        if (p.kind !== 'module' || this.known.has(p)) continue;
        this.known.add(p);
        // Softer than when you take it.
        if (p.found.tier !== 'common') play(p.found.tier, { volume: 0.55, delay });
      }
    }
    if (run.offer) play('crate');
    if (run.outcome === 'home' && !this.over) {
      this.over = true;
      play('home');
    }
  }
}
