import { expect, test, type Page } from '@playwright/test';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { type ModuleId, MODULES, worksIn } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { Fingers } from './fingers.ts';
import { openGrid, playerAt, showInPalette } from './helpers.ts';

test.setTimeout(90_000);
// Loot is only kept outside the test lab, where a new player starts.
test.use({ storageState: { cookies: [], origins: [] } });

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gun-builder.loot') ?? 'null'));

async function setOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Explore' }).tap();
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.locator('[data-testid=arena][data-player]').waitFor();
}

test('an expedition remembers what to look for, moves with one thumb, and asks before giving up', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 708 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore' }).tap();
  await page.getByRole('combobox', { name: 'Look for' }).selectOption('Igniter');
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.locator('[data-testid=arena][data-player]').waitFor();
  await expect(page.getByTestId('zone')).toHaveText('Outskirts');
  expect((await stored(page)).wanted).toBe('igniter');

  const start = await playerAt(page);
  const fingers = await Fingers.on(page);
  await fingers.down({ id: 1, x: 100, y: 550 });
  await fingers.move({ id: 1, x: 100, y: 500 });
  await expect.poll(async () => (await playerAt(page)).y).toBeLessThan(start.y - 60);
  await fingers.up();

  await page.getByRole('button', { name: 'Leave', exact: true }).tap();
  const ask = page.getByRole('region', { name: 'Give up?' });
  await expect(ask).toBeVisible();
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

test('what was brought home is kept, and shown before the next expedition', async ({ page }) => {
  await page.addInitScript(() => {
    const modules = { gate: { common: 2, rare: 1, epic: 0 }, conduit: { common: 9 }, nonsense: { common: 1 } };
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 120, cores: 1, modules, wanted: 'warhead', started: true }));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore' }).tap();
  const stores = page.getByRole('region', { name: 'Stores' });
  await expect(stores).toContainText('120 scrap, 1 core');
  await expect(stores.getByRole('listitem')).toHaveText(['Gate × 2', 'Gate Rare']);
  await expect(page.getByRole('combobox', { name: 'Look for' })).toHaveValue('warhead');
});

test('falling loses the haul', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await page.goto('/');
  await setOut(page);
  // Straight into the deeper zones, where standing still ends quickly.
  await page.keyboard.down('KeyW');
  const result = page.getByRole('region', { name: 'Result' });
  await expect(async () => {
    const leave = page.getByRole('button', { name: 'Leave them, stay light' });
    if (await leave.isVisible()) await leave.tap();
    await expect(result).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 75_000 });
  await expect(result).toContainText('Everything you carried is lost');
  await expect(result.getByRole('button', { name: 'Go again' })).toBeInViewport({ ratio: 1 });
  expect((await stored(page)).scrap).toBe(0);
});

/** With this in place of chance, the map is always the same, so the test can work out where things are. */
const CHANCE = 0.37;

const shieldOnly = (name: string) => !worksIn((Object.keys(MODULES) as ModuleId[]).find((id) => MODULES[id].name === name)!, 'gun');

/** Close enough to a crate or an exit to stay inside its circle. */
const BESIDE = 35;
/** Never faster than this, in pixels per millisecond. */
const FASTEST = 0.2;

/**
 * Walks to a spot with the keys. Each press is too short to go past it, however slowly the
 * page reacts, as walking back and forth over an exit never counts as waiting there.
 */
async function walkTo(page: Page, spot: { x: number; y: number }, until: () => Promise<boolean>): Promise<void> {
  await expect(async () => {
    if (await until()) return;
    const at = await playerAt(page);
    for (const [away, forward, back] of [[at.y - spot.y, 'KeyW', 'KeyS'], [at.x - spot.x, 'KeyA', 'KeyD']] as const) {
      if (Math.abs(away) > BESIDE) await page.keyboard.press(away > 0 ? forward : back, { delay: Math.abs(away) / FASTEST });
    }
    expect(await until()).toBe(true);
  }).toPass({ timeout: 60_000, intervals: [150] });
}

for (const [name, size] of Object.entries({ upright: { width: 375, height: 640 }, sideways: { width: 667, height: 330 } })) {
  test(`a module from a crate can be brought home on a small phone held ${name}`, async ({ page }) => {
    test.setTimeout(150_000);
    const map = new Expedition({ gun: STARTERS[0].build }, MODULES, SUITS.early, 10, null, CHANCE * 2 ** 32);
    await page.setViewportSize(size);
    await page.addInitScript((chance) => (Math.random = () => chance), CHANCE);
    await page.goto('/');
    await setOut(page);

    const crate = page.getByRole('region', { name: 'Crate' });
    await walkTo(page, map.crates[0], () => crate.isVisible());
    const choices = crate.getByRole('button', { name: /^(Common|Rare|Epic) / });
    await expect(choices).toHaveCount(3);
    for (const button of await crate.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
    // Presses right after it opens don't count.
    await page.waitForTimeout(400);
    await choices.first().tap();
    await expect(crate).toHaveCount(0);
    await expect(page.getByTestId('haul')).toContainText(/[1-9]\d* modules?/);

    const result = page.getByRole('region', { name: 'Result' });
    await walkTo(page, map.exits[0], () => result.isVisible());
    await expect(result).toContainText('Home with your haul');
    await expect(result.getByRole('button', { name: 'Go again' })).toBeInViewport({ ratio: 1 });
    const { modules, scrap } = await stored(page);
    expect(Object.keys(modules).length).toBeGreaterThan(0);
    expect(scrap).toBeGreaterThan(0);
    const found = await result.getByRole('listitem').filter({ hasText: 'New' }).first().textContent();
    await result.getByRole('button', { name: 'Back to builder' }).tap();
    // Ready to build with.
    const name = found!.replace(/( × \d+)? New$/, '');
    await openGrid(page, shieldOnly(name) ? 'Shield' : 'Gun');
    await expect((await showInPalette(page, name)).locator('.left')).toContainText(/[1-9]/);
  });
}

test('without storage, loot lasts until the page is closed', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('blocked'); } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore' }).tap();
  await page.getByRole('combobox', { name: 'Look for' }).selectOption('Gate');
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.getByRole('button', { name: 'Leave', exact: true }).tap();
  await page.getByRole('button', { name: 'Give up' }).tap();
  await page.getByRole('button', { name: 'Explore' }).tap();
  await expect(page.getByRole('combobox', { name: 'Look for' })).toHaveValue('gate');
});
