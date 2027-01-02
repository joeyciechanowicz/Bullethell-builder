import { describe, expect, test } from 'vitest';
import { paceAfter, Sparks } from '../src/render/sparks.ts';
import { createRandom } from '../src/sim/random.ts';

const burst = { x: 0, y: 0, count: 10, color: 0xffffff, speed: 300, seconds: 0.5 };
const flying = (sparks: Sparks) => sparks.all.filter((s) => s !== null);

describe('sparks', () => {
  test('fly out, slow down and go out', () => {
    const sparks = new Sparks(50, createRandom(1));
    sparks.add(burst);
    const [first] = flying(sparks);
    const speed = Math.hypot(first.vx, first.vy);
    sparks.step(0.1);
    expect(flying(sparks)).toHaveLength(10);
    expect(Math.hypot(first.x, first.y)).toBeGreaterThan(5);
    expect(Math.hypot(first.vx, first.vy)).toBeLessThan(speed);
    sparks.step(0.5);
    expect(flying(sparks)).toHaveLength(0);
  });

  test('never go over the limit, and the newest win', () => {
    const sparks = new Sparks(15, createRandom(1));
    sparks.add({ ...burst, color: 1 });
    sparks.add({ ...burst, color: 2 });
    sparks.add({ ...burst, color: 3, count: 8 });
    expect(flying(sparks)).toHaveLength(15);
    expect(flying(sparks).filter((s) => s.color === 3)).toHaveLength(8);
    sparks.add({ ...burst, color: 4, count: 400 });
    expect(flying(sparks).every((s) => s.color === 4)).toBe(true);
  });

  test('can be blown one way', () => {
    const sparks = new Sparks(50, createRandom(1));
    sparks.add({ ...burst, count: 40, toward: 0 });
    expect(flying(sparks).filter((s) => s.vx > 0).length).toBeGreaterThan(30);
  });
});

test('slow motion holds, then picks up to full speed', () => {
  const motion = { seconds: 2, pace: 0.25 };
  expect([0, 1, 1.5, 2, 9].map((t) => paceAfter(t, motion))).toEqual([0.25, 0.25, 0.625, 1, 1]);
});
