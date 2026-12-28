import { describe, expect, it } from 'vitest';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import { ShotForecast } from '../src/sim/pipeline/shot-forecast.ts';
import { createRandom } from '../src/sim/random.ts';

const starter = (name: string) => STARTERS.find((s) => s.name === name)!;
const gunFor = ({ build, suit }: (typeof STARTERS)[number]) => new Pipeline(build, MODULES, SUITS[suit]);

describe('forecasting the next shot', () => {
  it.each(STARTERS)('$name fires exactly when promised, for 60 seconds', (s) => {
    const gun = gunFor(s);
    const forecast = new ShotForecast(gun);
    let promised: number | null = null;
    let shots = 0;
    for (let tick = 0; tick < 3600; tick++) {
      const fired = gun.step(true).some((e) => e.type === 'shot');
      if (promised !== null) expect(fired).toBe(tick === promised);
      forecast.step(true, fired);
      const { next } = forecast;
      promised = next && tick + next.totalTicks - next.elapsedTicks;
      if (fired) shots++;
    }
    expect(shots).toBeGreaterThan(20);
  });

  it('fills steadily from empty to full while the loop charges', () => {
    const gun = gunFor(starter('Cooled loop'));
    const forecast = new ShotForecast(gun);
    const totals = new Set<number>();
    for (let tick = 0; ; tick++) {
      const fired = gun.step(true).some((e) => e.type === 'shot');
      if (fired) break;
      forecast.step(true, false);
      if (!forecast.next) expect(tick).toBeLessThan(5);
      else totals.add(forecast.next.totalTicks);
    }
    expect(totals.size).toBe(1);
    expect([...totals][0] / 60).toBeLessThan(2.6);
  });

  it('covers the wait while a gun recovers from overheating', () => {
    const gun = gunFor(starter('Simple repeater'));
    const forecast = new ShotForecast(gun);
    let longest = 0;
    for (let tick = 0; tick < 1800; tick++) {
      forecast.step(true, gun.step(true).some((e) => e.type === 'shot'));
      if (gun.overheated) longest = Math.max(longest, forecast.next?.totalTicks ?? 0);
    }
    expect(longest / 60).toBeGreaterThan(1);
  });

  it('starts again when the trigger changes, and expects nothing from an idle gun', () => {
    const gun = gunFor(starter('Cooled loop'));
    const forecast = new ShotForecast(gun);
    const random = createRandom(7);
    const run = (held: boolean) => {
      const fired = gun.step(held).some((e) => e.type === 'shot');
      const due = forecast.next;
      forecast.step(held, fired);
      return { fired, due };
    };
    for (let burst = 0; burst < 40; burst++) {
      const held = burst % 2 === 0;
      const length = 5 + Math.floor(random() * 120);
      run(held);
      for (let i = 1; i < length; i++) {
        const { fired, due } = run(held);
        if (due) expect(fired).toBe(due.totalTicks - due.elapsedTicks === 1);
      }
    }
    for (let i = 0; i < 60 * 60; i++) run(false);
    expect(forecast.next).toBeNull();
  });

  it('never disturbs the gun it is watching', () => {
    const watched = gunFor(starter('Cooled loop'));
    const alone = gunFor(starter('Cooled loop'));
    const forecast = new ShotForecast(watched);
    for (let tick = 0; tick < 1200; tick++) {
      const held = tick % 200 < 150;
      const events = watched.step(held);
      expect(events).toEqual(alone.step(held));
      forecast.step(held, events.some((e) => e.type === 'shot'));
    }
    expect(watched.totals).toEqual(alone.totals);
    expect(watched.status()).toEqual(alone.status());
  });
});
