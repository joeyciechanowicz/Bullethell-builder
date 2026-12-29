import { expect, test, type Page } from '@playwright/test';
import { module, openGrid } from './helpers.ts';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gun-builder.loot') ?? 'null'));
const bench = (page: Page) => page.getByRole('dialog');
const add = (page: Page, grade: string) => page.getByRole('button', { name: `Upgrade ${grade}` });
const dps = async (page: Page) => Number(await page.getByTestId('dps').textContent());

/** The starting set, plus these. Old saves count by tier. */
async function begin(page: Page, scrap: number, modules: object): Promise<void> {
  await page.addInitScript(
    (loot) => localStorage.getItem('gun-builder.loot') ?? localStorage.setItem('gun-builder.loot', JSON.stringify(loot)),
    { scrap, cores: 0, modules, wanted: null },
  );
  await page.goto('/');
}

async function openWorkshop(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await bench(page).getByRole('listitem').filter({ hasText: name }).getByRole('button').tap();
}

test('spare copies make the generator you wear better, in three taps', async ({ page }) => {
  await begin(page, 100, { generator: { common: 2, rare: 0, epic: 0 } });
  await expect(page.getByTestId('dps')).toHaveText('74');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  // Whatever can be upgraded comes first.
  const first = bench(page).getByRole('listitem').first();
  await expect(first).toContainText('Explosion generator');
  await expect(first).toContainText('Ready');
  await first.getByRole('button').tap();
  await add(page, 'Common 1★').tap();
  await expect(page.getByTestId('scrap')).toHaveText('70');
  await expect(bench(page)).toContainText('2% more damage than new');
  await expect(add(page, 'Common 2★')).toBeDisabled();
  await expect(bench(page)).toContainText('Needs 3 more common copies');
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect.poll(() => dps(page)).toBeGreaterThan(74);

  await page.reload();
  await module(page, 'Explosion generator').tap();
  await page.getByRole('button', { name: 'Details' }).tap();
  await expect(page.getByRole('region', { name: 'Selected module' })).toContainText('2% more damage');
  // Straight to the same module.
  await page.getByRole('button', { name: 'Upgrade it' }).tap();
  await expect(bench(page).getByRole('heading', { name: 'Explosion generator' })).toBeVisible();
});

test('a fifth star leads to the next tier, and lighter modules free up weight', async ({ page }) => {
  await begin(page, 1000, { absorber: Array.from({ length: 15 }, (_, i) => (i === 4 ? 1 : i === 0 ? 3 : 0)), radiator: { common: 0, rare: 1, epic: 0 } });
  // The rare radiator goes on by itself, so 4 less 11% comes off the 40 the first set weighs.
  await expect(page.getByRole('group', { name: 'Weight: 39.6 of 40' })).toBeVisible();
  await openWorkshop(page, 'Absorber');
  await expect(add(page, 'Common 5★')).toHaveText('Make it rare');
  await add(page, 'Common 5★').tap();
  await expect(bench(page)).toContainText('Blocks 11% more than new');
  expect((await stored(page)).modules.absorber[5]).toBe(1);
});

test('modules in use are not used up, and rare ones are not broken down by accident', async ({ page }) => {
  await begin(page, 100, { radiator: { common: 1, rare: 0, epic: 0 }, collector: { common: 0, rare: 2, epic: 0 }, accelerator: { common: 3, rare: 0, epic: 0 } });
  await openWorkshop(page, 'Collector');
  await page.getByRole('button', { name: 'Break down a Common 1★ for 5 scrap' }).tap();
  await expect(page.getByTestId('scrap')).toHaveText('105');
  await page.getByRole('button', { name: 'Break down a Rare 1★ for 40 scrap' }).tap();
  await expect(page.getByTestId('scrap')).toHaveText('105');
  await page.getByRole('button', { name: 'Really break down your rare?' }).tap();
  await expect(page.getByTestId('scrap')).toHaveText('145');
  // The last one is on the shield.
  await expect(page.getByRole('button', { name: /reak down/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'All modules' }).tap();
  await expect(bench(page).getByRole('listitem').first()).toContainText('Accelerator');
  await page.getByRole('button', { name: 'Close' }).tap();
  await openGrid(page, 'Shield');
  await expect(module(page, 'Collector')).toHaveCount(1);
});

test('the test lab can try every module at any level', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gun-builder.mode', '"lab"'));
  await page.goto('/');
  await expect(page.getByTestId('dps')).toHaveText('74');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await page.getByRole('button', { name: 'Epic 5★' }).tap();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.getByTestId('dps')).toHaveText('133');
  await page.reload();
  await expect(page.getByTestId('dps')).toHaveText('133');
});
