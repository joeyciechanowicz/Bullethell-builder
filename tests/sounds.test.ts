import { describe, expect, test } from 'vitest';
import { BattleSounds } from '../src/audio/battle-sounds.ts';
import { type PlayOptions, Throttle } from '../src/audio/player.ts';
import { SOUNDS, type SoundName } from '../src/audio/sounds.ts';
import { render, SAMPLE_RATE } from '../src/audio/synth.ts';
import type { Commands, Loadout, StepResult } from '../src/sim/combat/arena.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { explore, type Plan } from './explorer.ts';

const NAMES = Object.keys(SOUNDS) as SoundName[];

/** What is left on a speaker that plays little below this pitch. */
function onPhone(wave: Float32Array, below = 250): Float32Array {
  const keep = Math.exp((-2 * Math.PI * below) / SAMPLE_RATE);
  let out = wave;
  for (let pass = 0; pass < 2; pass++) {
    let [last, before] = [0, 0];
    out = out.map((v) => {
      last = keep * (last + v - before);
      before = v;
      return last;
    });
  }
  return out;
}

describe('sounds', () => {
  test.each(NAMES)('%s is as loud as it can be, and ends without a click', (name) => {
    const wave = render(SOUNDS[name].layers);
    const peak = wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    expect(peak).toBeCloseTo(1, 5);
    expect(Math.abs(wave[wave.length - 1])).toBeLessThan(0.02);
    expect(wave.length / SAMPLE_RATE).toBeLessThan(3);
  });

  test.each(NAMES)('%s can be heard on a phone', (name) => {
    const heard = onPhone(render(SOUNDS[name].layers)).reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    expect(heard).toBeGreaterThan(0.25);
  });

  test('wait for their turn', () => {
    const throttle = new Throttle();
    expect(throttle.allow('shot', 0)).toBe(true);
    expect(throttle.allow('shot', SOUNDS.shot.gap / 2)).toBe(false);
    expect(throttle.allow('pop', SOUNDS.shot.gap / 2)).toBe(true);
    expect(throttle.allow('shot', SOUNDS.shot.gap * 1.1)).toBe(true);
  });
});

describe('a fight', () => {
  const loadout = { gun: STARTERS.find((s) => s.name === 'Cooled loop')!.build, shield: STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build };

  /** Everything heard on a whole trip. */
  function listen(plan: Plan, prepare?: (run: Expedition) => void, worn: Loadout = loadout) {
    const run = new Expedition(worn, MODULES, SUITS.mid, 1000, { level: 'plain', seed: 1 });
    prepare?.(run);
    const heard: { name: SoundName; options?: PlayOptions }[] = [];
    const sounds = new BattleSounds(run, (name, options) => heard.push({ name, options }));
    const step = run.step.bind(run);
    run.step = (commands: Commands) => {
      const result = step(commands);
      sounds.hear(result);
      return result;
    };
    explore(run, plan, 400);
    const count = (name: SoundName) => heard.filter((h) => h.name === name).length;
    return { run, heard, count };
  }

  test('on the way home sounds like one', () => {
    const { run, heard, count } = listen({ zones: 1 });
    expect(run.outcome).toBe('home');
    for (const name of ['shot', 'hit', 'pop', 'scrap', 'crate'] as const) expect(count(name), name).toBeGreaterThan(0);
    expect(count('crate')).toBe(run.crates.filter((c) => c.open).length);
    expect(count('fall')).toBe(0);
    expect(heard.filter((h) => h.name === 'home')).toHaveLength(1);
    // And then it is quiet.
    const before = heard.length;
    for (let i = 0; i < 60; i++) run.step({ moveX: 0, moveY: 0 });
    expect(heard).toHaveLength(before);
    for (const { name, options } of heard) {
      expect(options?.volume ?? 1, name).toBeLessThanOrEqual(1);
      expect(options?.pitch ?? 1, name).toBeGreaterThan(0.4);
      expect(options?.pitch ?? 1, name).toBeLessThan(2.5);
    }
  });

  test('that is lost ends with a fall, once', () => {
    const { run, count } = listen({ zones: 3, careful: 0 }, (r) => (r.health = 1), { gun: { width: 6, height: 6, placements: [] } });
    expect(run.outcome).toBe('lost');
    expect(count('fall')).toBe(1);
    expect(count('home')).toBe(0);
  });

  test('with a boss has it roar, and then go up', () => {
    const { run, count } = listen({ zones: 0, boss: true, careful: -1 }, (r) => {
      Object.assign(r.player, { x: r.size.width / 2, y: 900 });
      const step = r.step.bind(r);
      r.step = (commands): ReturnType<Expedition['step']> => {
        r.health = 100;
        if (r.boss?.awake && r.boss.body.age > 2) r.boss.body.health = Math.min(r.boss.body.health, 1);
        return step(commands);
      };
    });
    expect(run.haul.boss).toBe('sentry');
    expect(count('roar')).toBe(1);
    expect(count('boss down')).toBe(1);
  });

  test('sounds deeper with a heavier gun', () => {
    const pitch = (name: string) => {
      const run = new Expedition({ gun: STARTERS.find((s) => s.name === name)!.build }, MODULES, SUITS.late, 1000, { level: 'plain', seed: 1 });
      const pitches: number[] = [];
      const sounds = new BattleSounds(run, (sound, options) => sound === 'shot' && pitches.push(options!.pitch!));
      for (let i = 0; i < 60 * 20; i++) {
        run.health = 100;
        sounds.hear(run.step({ moveX: 0, moveY: 0 }) as StepResult);
      }
      return { pitch: pitches.reduce((a, b) => a + b, 0) / pitches.length, damage: run.gun.totals.damageFired / pitches.length };
    };
    const guns = ['Simple repeater', 'Cooled loop'].map(pitch).sort((a, b) => a.damage - b.damage);
    expect(guns[0].damage).toBeLessThan(guns[1].damage);
    expect(guns[0].pitch).toBeGreaterThan(guns[1].pitch);
  });
});
