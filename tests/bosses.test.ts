import { describe, expect, test } from 'vitest';
import { bank, startingLoot } from '../src/sim/collection.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { BOSS_KINDS, type BossKind, BOSS_DISTANCE, BOSSES, FURY, GAP_STRAY, isBoss } from '../src/sim/content/bosses.ts';
import { LAIR_HEIGHT } from '../src/sim/content/expedition.ts';
import { LEVEL_IDS, type LevelId, LEVELS } from '../src/sim/content/levels.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { PLAYER_RADIUS, SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import { explore } from './explorer.ts';

const STILL = { moveX: 0, moveY: 0 };
const NO_GUN = { width: 1, height: 1, placements: [] };
const GOOD = {
  gun: STARTERS.find((s) => s.name === 'Cooled loop')!.build,
  shield: STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build,
};

/** Nobody gets as far as the Ironworks with modules fresh from the start. These are at rare 5 stars. */
const BETTER = {
  gun: { ...GOOD.gun, placements: GOOD.gun.placements.map((p) => ({ ...p, grade: 9 })) },
  shield: { ...GOOD.shield, placements: GOOD.shield.placements.map((p) => ({ ...p, grade: 9 })) },
};

const levelOf = (boss: BossKind): LevelId => LEVEL_IDS.find((id) => LEVELS[id].bosses.includes(boss))!;
const rehearse = (boss: BossKind, seed = 1) => ({ level: levelOf(boss), boss, seed, rehearse: true });

/** Unarmed in the lair, with the boss awake. */
function face(kind: BossKind, seed = 1): Expedition {
  const run = new Expedition({ gun: NO_GUN }, MODULES, SUITS.mid, 1000, rehearse(kind, seed));
  Object.assign(run.player, { x: run.size.width / 2, y: LAIR_HEIGHT - 100 });
  run.step(STILL);
  return run;
}

/** Watches for a while without ever dying. */
function watch(run: Expedition, seconds: number, see: (run: Expedition, step: ReturnType<Expedition['step']>) => void): void {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) {
    run.health = 100;
    see(run, run.step(STILL));
  }
}

/** What it did in this long: the most shots and marks at once, everyone it called, and whether it charged. */
function habits(run: Expedition, seconds: number) {
  const seen = { shots: 0, marks: 0, charges: 0, called: new Set<object>() };
  let rushing = false;
  watch(run, seconds, ({ enemyShots, marks, boss, enemies }) => {
    seen.shots = Math.max(seen.shots, enemyShots.length);
    seen.marks = Math.max(seen.marks, marks.length);
    if (boss!.rush && !rushing) seen.charges++;
    rushing = boss!.rush !== null;
    for (const e of enemies) if (!isBoss(e.kind) && Math.hypot(e.x - boss!.body.x, e.y - boss!.body.y) < 200 && e.age < 0.1) seen.called.add(e);
  });
  return seen;
}

/** Leaves it with this share of its health. */
const wound = (run: Expedition, share: number) => (run.boss!.body.health = run.boss!.body.maxHealth * share);

/** Beats it at the next step. */
function beat(run: Expedition) {
  const { body } = run.boss!;
  body.health = 1;
  body.burning = 1000;
  for (let i = 0; i < 60; i++) {
    const step = run.step(STILL);
    if (step.killed.includes(body)) return step;
  }
  throw new Error('It would not fall');
}

describe('bosses', () => {
  test('one waits in the lair, asleep until you come in', () => {
    const run = new Expedition({ gun: NO_GUN }, MODULES, SUITS.mid, 1000, rehearse('kiln'));
    run.step(STILL);
    expect(run.boss).toMatchObject({ kind: 'kiln', awake: false });
    expect(run.enemies).toContain(run.boss!.body);
    const { x, y } = run.boss!.body;
    run.player.y = LAIR_HEIGHT - 1;
    run.step(STILL);
    expect(run.boss!.awake).toBe(true);
    expect(run.boss!.body.y).toBeLessThan(LAIR_HEIGHT);
    expect(Math.hypot(run.boss!.body.x - x, run.boss!.body.y - y)).toBeLessThan(5);
  });

  test('nobody is there while you are still far away', () => {
    const run = new Expedition(GOOD, MODULES, SUITS.mid, 1000, { level: 'plain' });
    for (let i = 0; i < 60; i++) run.step(STILL);
    expect(run.boss).toBeNull();
  });

  test('crates and exits stay out of the lair', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { crates, exits } = new Expedition(GOOD, MODULES, SUITS.mid, 10, { level: LEVEL_IDS[seed % LEVEL_IDS.length], seed });
      for (const { y } of [...crates, ...exits]) expect(y).toBeGreaterThan(LAIR_HEIGHT + 50);
    }
  });

  test('it has far more health than anyone else', () => {
    const run = face('hive');
    const { toughness } = LEVELS.swarm.stretches[2];
    expect(run.boss!.body.maxHealth).toBeGreaterThan(BOSSES.hive.health * toughness);
    expect(BOSSES.hive.health).toBeGreaterThan(5 * 360);
  });

  test('each has its own way to fight', () => {
    const [sentry, brood, hive, bellows, governor, kiln, crane, foreman, ram] = BOSS_KINDS.map((kind) => habits(face(kind), 20));
    expect(sentry).toMatchObject({ marks: 0, charges: 0 });
    expect(sentry.called.size).toBe(0);
    expect(brood.called.size).toBeGreaterThanOrEqual(3);
    expect(brood.marks).toBeGreaterThanOrEqual(2);
    expect(hive.called.size).toBeGreaterThanOrEqual(7);
    expect(hive.marks).toBe(0);
    expect(bellows.marks).toBeGreaterThanOrEqual(11);
    expect(governor.shots).toBeGreaterThan(30);
    expect(governor.called.size).toBeGreaterThanOrEqual(3);
    expect(kiln.marks).toBeGreaterThanOrEqual(3);
    expect(kiln.charges).toBe(0);
    expect(crane.marks).toBeGreaterThanOrEqual(3);
    expect(crane.shots).toBeGreaterThan(40);
    expect(foreman.marks).toBeGreaterThanOrEqual(24);
    expect(ram.charges).toBeGreaterThanOrEqual(2);
    for (const { shots } of [sentry, hive, kiln, ram]) expect(shots).toBeGreaterThan(8);
  });

  test.each(BOSS_KINDS)('%s gets worse below half health', (kind) => {
    const attacks = BOSSES[kind].attacks.filter((a) => a.furious);
    expect(attacks.length).toBeGreaterThan(0);
    const run = face(kind);
    expect(run.boss!.furious).toBe(false);
    wound(run, FURY - 0.01);
    expect(run.boss!.furious).toBe(true);
  });

  test('marked ground only hurts whoever is still on it', () => {
    const hurtAt = (away: number) => {
      const run = face('kiln');
      let hurt = 0;
      let landed = false;
      while (!landed) {
        run.health = 100;
        run.enemyShots = [];
        run.enemies = run.enemies.filter((e) => e === run.boss!.body);
        const mark = run.marks[0];
        if (mark) Object.assign(run.player, { x: mark.x + mark.radius + away, y: mark.y });
        const step = run.step(STILL);
        if (step.landed.length === 0) continue;
        landed = true;
        hurt = step.hurt;
      }
      return hurt;
    };
    expect(hurtAt(-20)).toBeGreaterThan(5);
    expect(hurtAt(10)).toBe(0);
  });

  test('you have time to walk off a mark, even with a heavy build', () => {
    const slowest = 95;
    for (const { attacks } of Object.values(BOSSES)) {
      for (const { strike } of attacks) {
        if (strike.kind === 'marks' || strike.kind === 'drop' || strike.kind === 'stamp') expect(slowest * strike.fuse).toBeGreaterThan(strike.radius);
      }
    }
  });

  test('the Bellows drags you in, but never all the way, and pushes you off when furious', () => {
    const moved = (furious: boolean) => {
      const run = face('bellows');
      if (furious) wound(run, FURY - 0.01);
      const gap = () => Math.hypot(run.player.x - run.boss!.body.x, run.player.y - run.boss!.body.y);
      const wanted = (pull = 0) => (furious ? pull < 0 : pull > 0);
      while (!wanted(run.boss!.breath?.pull)) watch(run, 1 / TICKS_PER_SECOND, () => {});
      const before = gap();
      let nearest = before;
      while (run.boss!.breath) watch(run, 1 / TICKS_PER_SECOND, () => (nearest = Math.min(nearest, gap())));
      return { by: gap() - before, nearest };
    };
    expect(moved(false).by).toBeLessThan(-60);
    expect(moved(false).nearest).toBeGreaterThan(BOSSES.bellows.radius + PLAYER_RADIUS);
    expect(moved(true).by).toBeGreaterThan(60);
  });

  test('a wall of shots has one gap, which even a heavy build can reach in time', () => {
    const slowest = 95;
    for (const { attacks } of Object.values(BOSSES)) {
      for (const { strike } of attacks) {
        if (strike.kind !== 'wall') continue;
        const furthest = (GAP_STRAY * strike.gap + 0.5) * strike.spacing;
        const room = ((strike.gap + 1) / 2) * strike.spacing - PLAYER_RADIUS - 5;
        expect((slowest * BOSS_DISTANCE) / strike.speed).toBeGreaterThan(furthest - room);
      }
    }
    const run = face('governor');
    while (run.enemyShots.length === 0) watch(run, 1 / TICKS_PER_SECOND, () => {});
    const { x, y } = run.boss!.body;
    const angle = Math.atan2(run.enemyShots[0].vy, run.enemyShots[0].vx);
    const along = run.enemyShots.map((s) => (s.y - y) * Math.cos(angle) - (s.x - x) * Math.sin(angle)).sort((a, b) => a - b);
    const gaps = along.slice(1).map((at, i) => Math.round((at - along[i]) / 40));
    expect(gaps.filter((gap) => gap > 1)).toEqual([5]);
  });

  test('the Crane leaves wrecks that stop its own shots, and they go when it does', () => {
    const run = face('crane');
    const dropped = () => run.wrecks.filter((w) => w.dropped).length;
    let most = 0;
    watch(run, 40, () => (most = Math.max(most, dropped())));
    expect(most).toBeGreaterThanOrEqual(3);
    expect(most).toBeLessThanOrEqual(7);
    // Behind one of them.
    const { body } = run.boss!;
    const wreck = { x: body.x, y: body.y + 150, radius: 38, dropped: true };
    run.wrecks = [wreck];
    run.enemies = [body];
    run.marks = [];
    run.enemyShots = Array.from({ length: 5 }, (_, i) => ({ x: wreck.x + i * 6 - 12, y: wreck.y - 60, vx: 0, vy: 200, damage: 7, secondsLeft: 5 }));
    for (let i = 0; i < 40; i++) {
      Object.assign(run.player, { x: wreck.x, y: wreck.y + 60 });
      run.step(STILL);
      expect(run.enemyShots.every((s) => s.vx !== 0 || s.y < wreck.y)).toBe(true);
    }
    beat(run);
    expect(run.wrecks).toEqual([]);
  });

  test('the Foreman calls bulwarks one at a time, and never has more than two', () => {
    const run = face('foreman');
    const called = new Set<object>();
    watch(run, 60, () => {
      // Only those it called itself.
      run.enemies = run.enemies.filter((e) => e === run.boss!.body || called.has(e) || (e.kind === 'bulwark' && e.age < 0.1 && Math.hypot(e.x - run.boss!.body.x, e.y - run.boss!.body.y) < 120));
      const before = called.size;
      for (const e of run.enemies) if (e !== run.boss!.body) called.add(e);
      expect(called.size - before).toBeLessThanOrEqual(1);
    });
    expect(called.size).toBe(2);
  });

  test('the Foreman moves the floor both ways, and there is always somewhere safe to step', () => {
    const run = face('foreman');
    const ways = new Set<number>();
    watch(run, 60, () => {
      const { haul } = run.boss!;
      if (haul) ways.add(Math.sign(haul.speed));
    });
    expect(ways).toEqual(new Set([1, -1]));

    const { attacks } = BOSSES.foreman;
    const strikes = attacks.map((a) => a.strike);
    const stamp = strikes.find((s) => s.kind === 'stamp')!;
    const haul = strikes.find((s) => s.kind === 'haul')!;
    const slowest = 95;
    const step = slowest * stamp.fuse;
    const drift = haul.speed * stamp.fuse;
    for (let x = 0; x < stamp.spacing * 2; x += 10) {
      for (let y = 0; y < stamp.spacing * 2; y += 10) {
        const safe = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2).some((angle) => {
          const [toX, toY] = [x + drift + Math.cos(angle) * step * 0.8, y + Math.sin(angle) * step * 0.8];
          for (let i = -2; i <= 5; i++) {
            for (let j = -2; j <= 5; j++) if ((i + j) % 2 === 0 && Math.hypot(toX - i * stamp.spacing, toY - j * stamp.spacing) <= stamp.radius) return false;
          }
          return true;
        });
        expect(safe).toBe(true);
      }
    }
  });

  test('a charge goes where it showed it would', () => {
    const run = face('ram');
    while (!run.boss!.rush) run.step(STILL);
    run.health = 100;
    const { angle } = run.boss!.rush;
    // Steps out of the way.
    Object.assign(run.player, { x: 40, y: LAIR_HEIGHT - 20 });
    const from = { ...run.boss!.body };
    while (run.boss!.rush) {
      run.health = 100;
      run.step(STILL);
    }
    const { x, y } = run.boss!.body;
    expect(Math.hypot(x - from.x, y - from.y)).toBeGreaterThan(150);
    expect(Math.cos(Math.atan2(y - from.y, x - from.x) - angle)).toBeGreaterThan(0.95);
  });

  test('leaving the lair lets it recover, and it does not follow', () => {
    const run = face('hive');
    wound(run, 0.5);
    run.player.y = LAIR_HEIGHT + 200;
    watch(run, 3, () => (run.player.y = LAIR_HEIGHT + 200));
    const { body } = run.boss!;
    expect(body.health / body.maxHealth).toBeCloseTo(0.65, 1);
    expect(body.y).toBeLessThan(LAIR_HEIGHT);
  });

  test('fewer of the usual enemies come during the fight', () => {
    const arrivals = (inside: boolean) => {
      const run = face('kiln');
      const seen = new Set<object>();
      watch(run, 15, ({ enemies }) => {
        run.player.y = inside ? LAIR_HEIGHT - 100 : LAIR_HEIGHT + 200;
        for (const e of enemies) seen.add(e);
      });
      return seen.size;
    };
    expect(arrivals(true)).toBeLessThan(arrivals(false) * 0.6);
  });

  test('when it falls, so does everything around it, and it leaves loot and a way out', () => {
    const run = face('hive');
    watch(run, 8, () => {});
    expect(run.enemies.length).toBeGreaterThan(3);
    const before = run.exits.length;
    const pickups = run.pickups.length;
    beat(run);
    expect(run.boss).toBeNull();
    expect(run.enemies).toHaveLength(0);
    expect(run.enemyShots).toHaveLength(0);
    expect(run.haul.boss).toBe('hive');
    expect(run.exits).toHaveLength(before + 1);
    expect(run.exits[before].y).toBeLessThan(LAIR_HEIGHT);
    const left = run.pickups.slice(pickups);
    expect(left.filter((p) => p.kind === 'core').length).toBeGreaterThanOrEqual(run.level.bossLoot.cores);
    expect(left.filter((p) => p.kind === 'module' && p.found.tier !== 'common').length).toBeGreaterThanOrEqual(run.level.bossLoot.modules.length);
    // Within reach of someone who can't leave the map.
    for (const { x, y } of left) {
      expect(Math.min(x, run.size.width - x, y)).toBeGreaterThan(PLAYER_RADIUS);
    }
    // It stays down.
    run.step(STILL);
    expect(run.boss).toBeNull();
  });

  test('bosses shrug off effects that take a share of health', () => {
    const run = face('hive');
    run.offer = { choices: [{ boost: 'static', level: 3 }], scrap: 0 };
    run.choose(0);
    const { body } = run.boss!;
    let worst = 0;
    let shocks = 0;
    watch(run, 20, (_, { arcs, damage }) => {
      Object.assign(run.player, { x: body.x, y: body.y + body.radius + 20 });
      if (arcs.length === 0) return;
      shocks++;
      for (const d of damage) if (d.target === body) worst = Math.max(worst, d.damage);
    });
    expect(shocks).toBeGreaterThan(0);
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThan(body.maxHealth * 0.06);
  });

  test('where bosses take turns, the same one waits until you beat it and get home', () => {
    const loot = startingLoot();
    const haul = { level: 'old' as LevelId, threat: 1, scrap: 0, cores: 0, modules: [], legendary: null };
    expect(LEVELS.old.bosses).toContain(loot.boss);
    expect(bank(loot, { ...haul, boss: null }).boss).toBe(loot.boss);
    const after = bank(loot, { ...haul, boss: loot.boss });
    expect(after.boss).not.toBe(loot.boss);
    expect(bank(after, { ...haul, boss: after.boss }).boss).toBe(loot.boss);
    // Beating someone elsewhere changes nothing here.
    expect(bank(loot, { ...haul, level: 'swarm', boss: 'hive' }).boss).toBe(loot.boss);
  });

  test.each(BOSS_KINDS)('good gear with boosts can beat %s', (kind) => {
    const wins = [1, 2, 3].filter((seed) => {
      const gear = LEVELS[levelOf(kind)].cluster === 'iron' ? BETTER : GOOD;
      const run = new Expedition(gear, MODULES, SUITS.mid, 1000, rehearse(kind, seed));
      for (const crate of run.crates) crate.open = true;
      return explore(run, { zones: 3, boss: true, careful: 0 }, 150).haul.boss === kind;
    });
    expect(wins.length).toBeGreaterThan(0);
  });

  test.each(['hive', 'kiln', 'ram'] as const)('basic gear without boosts cannot beat %s', (kind) => {
    const basic = new Expedition({ gun: STARTERS[0].build }, MODULES, SUITS.early, 1000, rehearse(kind));
    for (const { boost } of basic.boosts.list) basic.boosts.take({ boost, level: 0 });
    for (const crate of basic.crates) crate.open = true;
    expect(explore(basic, { zones: 3, boss: true, careful: 0, plain: true }, 60).haul.boss).toBeNull();
  });
});
