import { expect, it } from 'vitest';
import { FixedStep } from '../src/app/fixed-step.ts';
import { readStick, STICK_REACH } from '../src/app/stick.ts';

it('ignores a resting thumb and never exceeds full push', () => {
  expect(readStick(100, 100, 104, 97)).toEqual({ x: 0, y: 0, push: 0 });
  expect(readStick(100, 100, 100 + STICK_REACH * 5, 100)).toEqual({ x: 1, y: 0, push: 1 });
  const slight = readStick(100, 100, 100, 100 + STICK_REACH * 0.25);
  expect(slight.y).toBeGreaterThan(0);
  expect(slight.y).toBeLessThan(0.15);
});

it.each([30, 60, 144])('runs 60 steps per second on a %i Hz screen', (rate) => {
  const clock = new FixedStep();
  let steps = 0;
  for (let i = 0; i < rate * 10; i++) clock.advance(1000 / rate, () => steps++);
  expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
});

it('skips ahead after a long pause', () => {
  const clock = new FixedStep();
  let steps = 0;
  clock.advance(60_000, () => steps++);
  expect(steps).toBe(5);
});
