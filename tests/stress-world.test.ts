import { expect, it } from 'vitest';
import { SpatialGrid } from '../src/sim/combat/spatial-grid.ts';
import { StressWorld } from '../src/sim/combat/stress-world.ts';
import { createRandom } from '../src/sim/random.ts';

it('spatial grid finds everything within reach, including at the edges', () => {
  const random = createRandom(7);
  const count = 300;
  const x = Float32Array.from({ length: count }, () => random() * 500);
  const y = Float32Array.from({ length: count }, () => random() * 300);
  const grid = new SpatialGrid(500, 300, 40, count);
  grid.rebuildFrom(x, y, count);
  for (const [px, py] of [[0, 0], [500, 300], [250, 150], [499, 10]]) {
    const found = new Set<number>();
    grid.near(px, py, 25, (i) => void found.add(i));
    for (let i = 0; i < count; i++) if (Math.hypot(x[i] - px, y[i] - py) <= 25) expect(found).toContain(i);
  }
});

it('stress world really sustains the load it claims, and repeats exactly', () => {
  const load = { enemies: 500, projectiles: 3000 };
  const a = new StressWorld(1600, 900, load);
  const b = new StressWorld(1600, 900, load);
  let projectiles = 0;
  for (let i = 0; i < 600; i++) {
    a.step();
    b.step();
    if (i >= 300) projectiles += a.projectiles.count / 300;
    expect(a.enemies.count).toBe(500);
  }
  expect(projectiles).toBeGreaterThan(2900);
  expect(a.hits).toBeGreaterThan(1000);
  expect(b.projectiles.x).toEqual(a.projectiles.x);
  expect(b.hits).toBe(a.hits);
});
