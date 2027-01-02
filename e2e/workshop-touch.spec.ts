import { expect, test, type Page } from '@playwright/test';
import { Fingers } from './fingers.ts';
import { enjoy, hold, module, showInPalette } from './helpers.ts';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gun-builder.loot') ?? 'null'));
const bench = (page: Page) => page.getByRole('dialog');
const row = (page: Page, name: string) => bench(page).getByRole('listitem').filter({ hasText: name });
const add = (page: Page, name: string) => page.getByRole('button', { name: `Upgrade ${name}` });
const dps = async (page: Page) => Number(await page.getByTestId('dps').textContent());

/** The starting set, plus these. Old saves count copies by tier or grade. */
async function begin(page: Page, scrap: number, modules: object): Promise<void> {
  await page.addInitScript(
    (loot) => localStorage.getItem('gun-builder.loot') ?? localStorage.setItem('gun-builder.loot', JSON.stringify(loot)),
    { scrap, cores: 0, modules, wanted: null },
  );
  await page.goto('/');
}

test('duplicates raise a module, and every copy with it, in a tap and a hold', async ({ page }) => {
  await begin(page, 100, { generator: { common: 4, rare: 0, epic: 0 } });
  await expect(page.getByTestId('dps')).toHaveText('122');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  // Whatever can be upgraded comes first.
  const first = bench(page).getByRole('listitem').first();
  await expect(first).toContainText('Explosion generator');
  await expect(first).toContainText('Ready: 8% more damage than new');
  // What it would do for the gun you wear.
  await expect(first).toContainText(/122 damage\/s → 1[2-9]\d damage\/s/);
  await hold(page, add(page, 'Explosion generator'));
  await expect(page.getByTestId('scrap')).toHaveText('70');
  await expect(first.getByRole('img', { name: 'Common 2★' })).toBeVisible();
  await expect(add(page, 'Explosion generator')).toBeDisabled();
  await expect(first).toContainText('Needs 1 more common');
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect.poll(() => dps(page)).toBeGreaterThan(122);

  await page.reload();
  await expect((await showInPalette(page, 'Explosion generator')).locator('.stars')).toContainText('2★');
  await module(page, 'Explosion generator').tap();
  await page.getByRole('button', { name: 'Details' }).tap();
  await expect(page.getByRole('region', { name: 'Selected module' })).toContainText('8% more damage');
  // Straight to the same module.
  await page.getByRole('button', { name: 'Upgrade it' }).tap();
  await expect(bench(page).getByRole('listitem').first()).toContainText('Explosion generator');
});

test('the whole tile charges up and goes off, and says what the module does', async ({ page }) => {
  await begin(page, 100, { generator: { common: 9, rare: 0, epic: 0 } });
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  const tile = row(page, 'Explosion generator');
  await tile.getByRole('button', { name: /^Explosion generator/ }).tap();
  await expect(tile).toContainText('Adds 20 charge. Runs very hot');
  await tile.getByRole('button', { name: /^Explosion generator/ }).tap();
  await expect(tile).not.toContainText('Adds 20 charge');

  const box = (await add(page, 'Explosion generator').boundingBox())!;
  const fingers = await Fingers.on(page);
  const press = () => fingers.down({ id: 1, x: box.x + 30, y: box.y + 20 });
  await press();
  await expect(tile).toHaveClass(/is-charging/);
  await expect(tile).toHaveClass(/is-raised/);
  await expect(tile).not.toHaveClass(/is-charging/);
  await fingers.up();
  await expect(page.getByTestId('scrap')).toHaveText('70');
  // Letting go too soon is nothing to celebrate, even right after an upgrade.
  await press();
  await expect(tile).toHaveClass(/is-charging/);
  await fingers.up();
  await expect(tile).not.toHaveClass(/is-charging/);
  await expect(tile).not.toHaveClass(/is-raised/);
  await expect(page.getByTestId('scrap')).toHaveText('70');
});

test('an upgrade takes holding, by finger or key, and a mark shows when one is ready', async ({ page }) => {
  await begin(page, 30, { generator: { common: 4, rare: 0, epic: 0 } });
  const upgrades = page.getByRole('button', { name: /^Upgrades/ });
  await expect(upgrades).toContainText('ready');
  await upgrades.tap();
  await expect(bench(page).getByRole('button', { name: /^Modules/ })).toContainText('ready');
  await expect(bench(page).getByRole('button', { name: /^Suit/ })).not.toContainText('ready');
  const button = add(page, 'Explosion generator');
  await button.tap();
  await expect(button).toContainText('Keep holding');
  await hold(page, button, 200);
  // Scrolling the list, with a finger that happened to start on the button.
  const at = (await button.boundingBox())!;
  const from = { x: at.x + 20, y: at.y + 20 };
  const fingers = await Fingers.on(page);
  await fingers.down({ id: 1, ...from });
  await fingers.glide(1, from, { x: from.x, y: from.y - 90 });
  await page.waitForTimeout(900);
  await fingers.up();
  await button.press('Enter');
  // As long as it would have taken.
  await page.waitForTimeout(900);
  await expect(page.getByTestId('scrap')).toHaveText('30');

  await button.press('Enter', { delay: 900 });
  await expect(page.getByTestId('scrap')).toHaveText('0');
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(upgrades).not.toContainText('ready');
});

test('screen readers, which cannot hold, upgrade with a press', async ({ page }) => {
  await begin(page, 30, { generator: { common: 4, rare: 0, epic: 0 } });
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await add(page, 'Explosion generator').dispatchEvent('click');
  await expect(page.getByTestId('scrap')).toHaveText('0');
});

test('copies saved with levels of their own become one, the best, with the rest as duplicates', async ({ page }) => {
  await begin(page, 1000, { absorber: Array.from({ length: 15 }, (_, i) => (i === 4 ? 1 : i === 0 ? 3 : 0)), radiator: { common: 5, rare: 1, epic: 0 } });
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  // A fifth star leads to the next tier.
  await expect(row(page, 'Absorber').getByRole('img', { name: 'Common 5★' })).toBeVisible();
  await hold(page, add(page, 'Absorber'));
  const moment = page.getByTestId('moment');
  await expect(moment).toContainText('Cold plates');
  await expect(moment).toContainText('Rare Absorber. Makes a third of the heat');
  for (const part of await moment.locator('strong, .module-picture, > span:last-child').all()) await expect(part).toBeInViewport({ ratio: 1 });
  await enjoy(page);
  await expect(row(page, 'Absorber').getByRole('img', { name: 'Rare 1★' })).toBeVisible();
  await expect(row(page, 'Radiator')).toContainText('Needs 2 more rare, or 17 more common');
  expect((await stored(page)).modules).toMatchObject({ absorber: { grade: 5, spare: 1 }, radiator: { grade: 5, spare: 5 } });
});

test('a module says what it will learn, and can be hunted for', async ({ page }) => {
  await begin(page, 100, { generator: { common: 6, rare: 0, epic: 0 } });
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  const tile = row(page, 'Explosion generator');
  await expect(tile).toContainText('At Rare: Safety valve, 50% found');
  await tile.getByRole('button', { name: /^Explosion generator/ }).tap();
  await expect(tile).toContainText('Rare: Safety valve. Blows off heat');
  await expect(tile).toContainText('Epic: Twin core.');
  await expect(tile).toContainText(/and \d+ damage\/s at Rare/);
  await tile.getByRole('button', { name: /^Hunt for this/ }).tap();
  await expect(tile).toContainText('Every crate has a part for it');
  expect((await stored(page)).hunted).toBe('generator');
  // Only one at a time, and it can be called off.
  const other = row(page, 'Bullet feeder');
  await other.getByRole('button', { name: /^Bullet feeder/ }).tap();
  await other.getByRole('button', { name: /^Hunt for this/ }).tap();
  await expect(tile).not.toContainText('Hunting');
  await other.getByRole('button', { name: /^Stop hunting/ }).tap();
  expect((await stored(page)).hunted).toBeNull();
});

test('breakthrough guns say what they are waiting for, and whether you have it', async ({ page }) => {
  await begin(page, 0, { generator: { common: 0, rare: 1, epic: 0 } });
  await page.getByRole('button', { name: 'Builds' }).tap();
  await expect(row(page, 'Double charge')).toContainText('✓ Your explosion generator is Rare');
  await expect(row(page, 'Twin stream')).toContainText('Comes alive with a rare bullet feeder');
});

test('the test lab can try every module at any level', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gun-builder.mode', '"lab"'));
  await page.goto('/');
  await expect(page.getByTestId('dps')).toHaveText('122');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await page.getByRole('button', { name: 'Epic 5★' }).tap();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.getByTestId('dps')).toHaveText('3645');
  await page.reload();
  await expect(page.getByTestId('dps')).toHaveText('3645');
});
