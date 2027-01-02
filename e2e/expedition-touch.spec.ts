import { expect, type Locator, test, type Page } from '@playwright/test';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { BOOSTS } from '../src/sim/content/boosts.ts';
import { type ModuleId, MODULES, worksIn } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { encodeBuild } from '../src/storage/build-code.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { Fingers } from './fingers.ts';
import { load, openGrid, playerAt, showInPalette } from './helpers.ts';

test.setTimeout(90_000);
// Loot is only kept outside the test lab, where a new player starts.
test.use({ storageState: { cookies: [], origins: [] } });

// Drawing is most of the work on a machine without graphics hardware, and below 12 frames a second the
// game itself slows down. Sharpness makes no difference to these tests, so they go without.
test.use({ deviceScaleFactor: 1 });

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gun-builder.loot') ?? 'null'));

async function setOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Explore' }).tap();
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.locator('[data-testid=arena][data-player]').waitFor();
}

test('an expedition starts from the star map, moves with one thumb, and asks before giving up', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 708 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore' }).tap();
  const map = page.getByRole('dialog', { name: 'Star map' });
  await expect(map).toContainText('Sentry');
  await expect(map.getByRole('list', { name: 'Found here' }).getByRole('listitem')).toHaveText(['Bullet feeder 1★', 'Scatter muzzle 1★', 'Splitter New', 'Long barrel New']);
  // The next one is still shut.
  await map.getByRole('button', { name: 'Nests, locked' }).tap();
  await expect(map).toContainText('Beat Landing');
  await expect(map.getByRole('button', { name: 'Set out' })).toBeDisabled();
  await map.getByRole('button', { name: 'Landing' }).tap();
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.locator('[data-testid=arena][data-player]').waitFor();
  await expect(page.locator('.where').getByRole('img', { name: 'Landing, part 1 of 3' })).toBeVisible();
  await expect(page.locator('.where').getByRole('img', { name: 'Danger 100%' })).toBeVisible();

  const start = await playerAt(page);
  const fingers = await Fingers.on(page);
  await fingers.down({ id: 1, x: 100, y: 550 });
  await fingers.move({ id: 1, x: 100, y: 500 });
  await expect.poll(async () => (await playerAt(page)).y).toBeLessThan(start.y - 60);
  await fingers.up();

  await page.getByRole('button', { name: 'Leave', exact: true }).tap();
  const ask = page.getByRole('region', { name: 'Give up?' });
  await expect(ask).toContainText('Landing');
  await expect(ask.getByRole('img', { name: /^10\d% danger$/ })).toBeVisible();
  // What you would lose.
  await expect(ask.getByRole('img', { name: '0 scrap' })).toBeVisible();
  // Nothing moves meanwhile.
  await page.waitForTimeout(200);
  const paused = await playerAt(page);
  await ask.getByRole('button', { name: 'Keep going' }).tap();
  await expect(ask).toHaveCount(0);
  expect(await playerAt(page)).toEqual(paused);
  await page.getByRole('button', { name: 'Leave', exact: true }).tap();
  await ask.getByRole('button', { name: 'Give up' }).tap();
  await expect(page.getByRole('region', { name: 'Expedition' })).toHaveCount(0);
  expect((await stored(page)).scrap).toBe(0);
});

test('the star map remembers what you beat, and where you last went', async ({ page }) => {
  await page.addInitScript(() => {
    const modules = { gate: { common: 2, rare: 1, epic: 0 }, conduit: { common: 9 }, nonsense: { common: 1 }, igniter: { grade: 5, spare: 0 } };
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 120, cores: 1, modules, wanted: 'warhead', beaten: ['plain', 'nests', 'nowhere'], boss: 'hive', started: true }));
  });
  await page.goto('/');
  const map = page.getByRole('dialog', { name: 'Star map' });
  await page.getByRole('button', { name: 'Explore' }).tap();
  // The first that is still to be beaten.
  await expect(map).toContainText('Hive');
  await expect(map).toContainText('Legendary');
  await map.getByRole('button', { name: 'Nests, beaten' }).tap();
  await expect(map.getByRole('list', { name: 'Found here' })).toContainText('Igniter Rare 1★');
  await map.getByRole('button', { name: 'Set out' }).tap();
  await expect(page.locator('.where').getByRole('img', { name: '3 nests left' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Explore' }).tap();
  await expect(map.getByRole('button', { name: 'Nests, beaten' })).toHaveAttribute('aria-pressed', 'true');

  // A swipe goes to the next cluster, which is still shut.
  await map.locator('.clusters').evaluate((all) => all.scrollTo({ left: all.clientWidth }));
  await expect(map.getByRole('heading', { name: 'Furnaces' })).toBeVisible();
  await expect(map).toContainText('Beat Hive');
  await map.getByRole('button', { name: 'Previous cluster' }).tap();
  await expect(map.getByRole('button', { name: 'Hive' })).toHaveAttribute('aria-pressed', 'true');
  await expect(map.getByRole('button', { name: 'Hive' })).toBeInViewport({ ratio: 1 });
});

test('a beaten cluster can be made harder, one Threat at a time', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('gun-builder.loot')) return;
    // Everything beaten once, from before there was Threat, when only the level was remembered.
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 0, cores: 0, modules: {}, beaten: ['plain', 'nests', 'swarm', 'old'], boss: 'ram', legendaries: ['siphon'], started: true }));
    localStorage.setItem('gun-builder.level', '"swarm"');
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore' }).tap();
  const map = page.getByRole('dialog', { name: 'Star map' });
  const threat = map.getByRole('group', { name: 'Threat' });
  await expect(threat.getByRole('status')).toHaveText('Threat 1');
  await expect(map.getByRole('button', { name: 'Hive, beaten' })).toBeVisible();
  await expect(threat.getByRole('button', { name: 'Less Threat' })).toBeDisabled();
  await threat.getByRole('button', { name: 'More Threat' }).tap();
  await expect(threat.getByRole('status')).toHaveText('Threat 2');
  await expect(threat.getByRole('button', { name: 'More Threat' })).toBeDisabled();
  for (const change of ['×1.6 enemy health', '×1.3 enemy damage', '×1.8 scrap']) await expect(map.getByRole('img', { name: change })).toBeVisible();
  // Nothing is beaten at this Threat yet, and all of it is open.
  for (const name of ['Landing', 'Nests', 'Hive']) await expect(map.getByRole('button', { name, exact: true })).toBeVisible();
  // The next cluster has yet to be beaten, and only its first level is open.
  await map.getByRole('button', { name: 'Next cluster' }).tap();
  await expect(map.getByRole('heading', { name: 'Ash Fields' })).toBeVisible();
  await expect(map.getByRole('button', { name: 'Pipeworks, locked' })).toBeVisible();
  await expect(threat).toHaveCount(0);
  await map.getByRole('button', { name: 'Next cluster' }).tap();
  await expect(map.getByRole('heading', { name: 'Ironworks' })).toBeVisible();
  // Whoever had beaten Wreckage, which is gone, has not beaten the Deep.
  await map.getByRole('button', { name: 'Next cluster' }).tap();
  await expect(map.getByRole('heading', { name: 'Deep' })).toBeVisible();
  await expect(map.getByRole('button', { name: 'Next cluster' })).toBeDisabled();
  await expect(map.getByRole('button', { name: 'Frozen Sea, locked' })).toBeVisible();
  await map.getByRole('button', { name: 'Previous cluster' }).tap();
  await map.getByRole('button', { name: 'Previous cluster' }).tap();
  await map.getByRole('button', { name: 'Previous cluster' }).tap();
  await expect(threat.getByRole('status')).toHaveText('Threat 2');
  await map.getByRole('button', { name: 'Set out' }).tap();
  await page.locator('[data-testid=arena][data-player]').waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Explore' }).tap();
  await expect(threat.getByRole('status')).toHaveText('Threat 2');
});

test('falling loses the haul', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 375, height: 640 });
  // Always the same map, on which this takes about 40 seconds. On others it can take three times as long.
  await page.addInitScript(() => (Math.random = () => 0.87));
  await page.goto('/');
  // Unarmed, so it doesn't take long.
  await load(page, 'Empty grid');
  await openGrid(page, 'Shield');
  await load(page, 'Empty grid');
  await setOut(page);
  // Straight into the deeper zones, where standing still ends quickly.
  await page.keyboard.down('KeyW');
  const result = page.getByRole('region', { name: 'Result' });
  await expect(async () => {
    const leave = page.getByRole('button', { name: /^Take the part/ });
    if (await leave.isVisible()) await leave.tap();
    await expect(result).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 120_000 });
  await expect(result).toContainText('Loot lost');
  await expect(result.getByRole('button', { name: 'Star map' })).toBeInViewport({ ratio: 1 });
  expect((await stored(page)).scrap).toBe(0);
});

/** With this in place of chance, the map is always the same, so the test can work out where things are. */
const CHANCE = 0.37;

const shieldOnly = (name: string) => !worksIn((Object.keys(MODULES) as ModuleId[]).find((id) => MODULES[id].name === name)!, 'gun');

/** Gear that can hold its own in the first zone, however slowly the page runs, and the modules it takes. */
function goodGear() {
  const gun = STARTERS.find((s) => s.name === 'Cooled loop')!.build;
  const shield = STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build;
  const ids = Object.keys(MODULES) as ModuleId[];
  const used = [gun, shield].flatMap((b) => b.placements.map((p) => p.module));
  const modules = Object.fromEntries(ids.filter((id) => used.includes(id)).map((id) => [id, { grade: 0, spare: 0 }]));
  return {
    gear: { code: encodeBuild(gun), shield: encodeBuild(shield, 'shield'), grid: 1, shieldGrid: 0, suit: SUITS.mid },
    loot: { scrap: 0, cores: 0, modules, started: true },
  };
}

/** Fills a list out to the most a long run could bring, to see that everything else still fits. */
const fillOut = (list: Locator, entries: string[]) =>
  list.evaluate((ul, texts) => {
    for (const text of texts) ul.append(Object.assign(document.createElement('li'), { textContent: text }));
  }, entries);

/** Close enough to a crate or an exit to stay inside its circle. */
const BESIDE = 35;
/** Never faster than this, in pixels per millisecond. */
const FASTEST = 0.2;

/**
 * Walks to a spot with the keys. Each press is too short to go past it, however slowly the
 * page reacts, as walking back and forth over an exit never counts as waiting there.
 */
async function walkTo(page: Page, spot: { x: number; y: number }, until: () => Promise<boolean>, beside = BESIDE): Promise<void> {
  await expect(async () => {
    if (await until()) return;
    const at = await playerAt(page);
    for (const [away, forward, back] of [[at.y - spot.y, 'KeyW', 'KeyS'], [at.x - spot.x, 'KeyA', 'KeyD']] as const) {
      if (Math.abs(away) > beside) await page.keyboard.press(away > 0 ? forward : back, { delay: Math.abs(away) / FASTEST });
    }
    expect(await until(), `at ${JSON.stringify(await playerAt(page))}, on the way to ${JSON.stringify(spot)}`).toBe(true);
  }).toPass({ timeout: 100_000, intervals: [150] });
}

for (const [name, size] of Object.entries({ upright: { width: 375, height: 640 }, sideways: { width: 667, height: 330 } })) {
  test(`a boost and a module make it through a run on a small phone held ${name}`, async ({ page }) => {
    test.setTimeout(240_000);
    const map = new Expedition({ gun: STARTERS[0].build }, MODULES, SUITS.early, 10, { level: 'plain', seed: CHANCE * 2 ** 32 });
    await page.setViewportSize(size);
    await page.addInitScript(({ chance, gear, loot }) => {
      Math.random = () => chance;
      if (localStorage.getItem('gun-builder.gear')) return;
      localStorage.setItem('gun-builder.gear', JSON.stringify(gear));
      localStorage.setItem('gun-builder.loot', JSON.stringify(loot));
    }, { chance: CHANCE, ...goodGear() });
    await page.goto('/');
    await setOut(page);

    const crate = page.getByRole('region', { name: 'Crate' });
    await walkTo(page, map.crates[0], () => crate.isVisible());
    const choices = crate.locator('.choice');
    // Three boosts, and a part to take home instead.
    await expect(choices).toHaveCount(4);
    // Which part depends on the fight so far, so on how fast the page runs.
    const part = (await choices.last().getAttribute('aria-label'))!.replace('Take the part: ', '');
    const had = Object.keys(goodGear().loot.modules).some((id) => MODULES[id as ModuleId].name === part);
    await expect(choices.last()).toContainText(had ? /\d% to (Rare|Epic)|(Rare|Epic) ready: / : 'New');
    test.info().annotations.push({ type: 'part', description: `${part}, ${had ? 'owned' : 'new'}` });
    // As it looks late in a run, with every boost there is.
    await crate.evaluate((panel) => panel.append(Object.assign(document.createElement('ul'), { className: 'found-list boost-list' })));
    await fillOut(crate.locator('.boost-list'), Object.values(BOOSTS).map((b) => `${b.name} 3`));
    // The longest any choice gets. Which boosts turn up depends on the fight too, so it tries them all and keeps the tallest.
    await crate.locator('.choice:not(.part) small:first-of-type').evaluateAll((texts, { text, boosts }) => {
      for (const small of texts) {
        small.after(Object.assign(document.createElement('small'), { textContent: text }));
        const choice = small.parentElement!;
        const show = (boost: string[]) => {
          choice.firstChild!.textContent = boost[0];
          small.textContent = boost[1].padEnd(80, ' and more');
          return choice.getBoundingClientRect().height;
        };
        const heights = boosts.map(show);
        show(boosts[heights.indexOf(Math.max(...heights))]);
      }
    }, { text: 'For your Superconductor, Thermal shock and Plasma', boosts: Object.values(BOOSTS).map((b) => [b.name, b.text(1)]) });
    await choices.last().locator('> span').evaluate((part) => {
      part.innerHTML = 'Furnace accelerator<b class="tier-rare"> Rare</b><small>To keep · <b class="road">Epic ready: Charged crossing</b></small>';
    });
    for (const button of await crate.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
    // Presses right after it opens don't count.
    await page.waitForTimeout(400);
    const choice = choices.first();
    const boost = (await choice.getAttribute('aria-label'))!.replace(/, level (\d)$/, ' $1');
    await choice.tap();
    await expect(crate).toHaveCount(0);

    // Its guards had a module. It may fall right where you stand, so it can be picked up before it is seen.
    const hasModule = async () => (await page.getByTestId('haul').getByRole('img', { name: /^[1-9]\d* modules?$/ }).count()) > 0;
    const onGround = () => page.getByTestId('arena').getAttribute('data-module');
    await expect(async () => {
      const spot = await onGround();
      if (spot) {
        const [x, y] = spot.split(',').map(Number);
        await walkTo(page, { x, y }, async () => (await hasModule()) || (await onGround()) !== spot, 15);
      }
      expect(await hasModule()).toBe(true);
    }).toPass({ timeout: 120_000 });

    const result = page.getByRole('region', { name: 'Result' });
    await walkTo(page, map.exits[0], () => result.isVisible());
    await expect(result).toContainText('Escaped');
    await expect(result.getByRole('button', { name: 'Star map' })).toBeInViewport({ ratio: 1 });
    const { scrap } = await stored(page);
    expect(scrap).toBeGreaterThan(0);
    const boosts = result.getByRole('list', { name: 'Your boosts' });
    const modules = result.getByRole('list', { name: 'Modules' });
    await expect(boosts).toContainText(boost);
    const found = (await modules.getByRole('listitem').first().locator('span').first().textContent())!;
    await fillOut(boosts, Object.values(BOOSTS).map((b) => `${b.name} 3`));
    await fillOut(modules, Object.values(MODULES).map((m) => `${m.name} × 2 Rare Better`));
    // As many breakthroughs as it ever names.
    await boosts.evaluate((list) => {
      const text = 'Epic furnace accelerator ready. Smooth bore. Pierces 1 more per 0.1 velocity, up to 12';
      const entries = [1, 2].map(() => Object.assign(document.createElement('li'), { textContent: text }));
      const all = Object.assign(document.createElement('ul'), { className: 'arrivals' });
      all.append(...entries);
      list.before(all);
    });
    await boosts.evaluate((list) => list.before(Object.assign(document.createElement('p'), { textContent: 'Kiln beaten' })));
    for (const button of await result.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
    // Without how many there were, or the places where a long name may break.
    const name = found.replace(/\s×\s\d+$/, '').replaceAll('\u00ad', '');
    await result.getByRole('button', { name: /^(Builder|Upgrade)/ }).tap();
    // With something to upgrade, it leads straight to the workshop.
    const upgrades = page.getByRole('dialog', { name: 'Upgrades' });
    if (await upgrades.isVisible()) await upgrades.getByRole('button', { name: 'Close' }).tap();
    // Ready to build with.
    await openGrid(page, shieldOnly(name) ? 'Shield' : 'Gun');
    await expect((await showInPalette(page, name)).locator('.stars')).toContainText('1★');
  });
}

test('without storage, loot lasts until the page is closed', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('blocked'); } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore' }).tap();
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.getByRole('button', { name: 'Leave', exact: true }).tap();
  await page.getByRole('button', { name: 'Give up' }).tap();
  await page.getByRole('button', { name: 'Explore' }).tap();
  await expect(page.getByRole('button', { name: 'Landing' })).toHaveAttribute('aria-pressed', 'true');
});
