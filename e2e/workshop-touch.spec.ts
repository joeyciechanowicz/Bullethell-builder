import { expect, test, type Page } from '@playwright/test';
import { module, showInPalette } from './helpers.ts';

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

test('duplicates raise a module, and every copy with it, in two taps', async ({ page }) => {
  await begin(page, 100, { generator: { common: 4, rare: 0, epic: 0 } });
  await expect(page.getByTestId('dps')).toHaveText('74');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  // Whatever can be upgraded comes first.
  const first = bench(page).getByRole('listitem').first();
  await expect(first).toContainText('Explosion generator');
  await expect(first).toContainText('Ready: 4% more damage than new');
  await add(page, 'Explosion generator').tap();
  await expect(page.getByTestId('scrap')).toHaveText('70');
  await expect(first.getByRole('img', { name: 'Common 2★' })).toBeVisible();
  await expect(add(page, 'Explosion generator')).toBeDisabled();
  await expect(first).toContainText('Needs 3 more common');
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect.poll(() => dps(page)).toBeGreaterThan(74);

  await page.reload();
  await expect((await showInPalette(page, 'Explosion generator')).locator('.stars')).toContainText('2★');
  await module(page, 'Explosion generator').tap();
  await page.getByRole('button', { name: 'Details' }).tap();
  await expect(page.getByRole('region', { name: 'Selected module' })).toContainText('4% more damage');
  // Straight to the same module.
  await page.getByRole('button', { name: 'Upgrade it' }).tap();
  await expect(bench(page).getByRole('listitem').first()).toContainText('Explosion generator');
});

test('copies saved with levels of their own become one, the best, with the rest as duplicates', async ({ page }) => {
  await begin(page, 1000, { absorber: Array.from({ length: 15 }, (_, i) => (i === 4 ? 1 : i === 0 ? 3 : 0)), radiator: { common: 5, rare: 1, epic: 0 } });
  // The rare radiator goes on by itself, so 4 less 18% comes off the 40 the first set weighs.
  await expect(page.getByRole('group', { name: 'Weight: 39.3 of 40' })).toBeVisible();
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  // A fifth star leads to the next tier.
  await expect(row(page, 'Absorber').getByRole('img', { name: 'Common 5★' })).toBeVisible();
  await add(page, 'Absorber').tap();
  await expect(row(page, 'Absorber').getByRole('img', { name: 'Rare 1★' })).toBeVisible();
  await expect(row(page, 'Radiator')).toContainText('Needs 3 more rare, or 43 more common');
  expect((await stored(page)).modules).toMatchObject({ absorber: { grade: 5, spare: 0 }, radiator: { grade: 5, spare: 5 } });
});

test('the test lab can try every module at any level', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gun-builder.mode', '"lab"'));
  await page.goto('/');
  await expect(page.getByTestId('dps')).toHaveText('74');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await page.getByRole('button', { name: 'Epic 5★' }).tap();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.getByTestId('dps')).toHaveText('182');
  await page.reload();
  await expect(page.getByTestId('dps')).toHaveText('182');
});
