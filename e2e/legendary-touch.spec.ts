import { expect, test, type Page } from '@playwright/test';
import { enjoy, hold, load, module, palette, showInPalette } from './helpers.ts';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gun-builder.loot') ?? 'null'));
const dialog = (page: Page) => page.getByRole('dialog');
const press = (page: Page, name: string | RegExp) => dialog(page).getByRole('button', { name }).tap();

/** Goes ahead with the upgrade, which then fills the screen. */
async function make(page: Page, name: string): Promise<void> {
  await hold(page, dialog(page).getByRole('button', { name: `Make it ${name}` }));
  await expect(page.getByTestId('moment')).toContainText(name);
  await enjoy(page);
}

async function begin(page: Page, mode: 'gear' | 'lab', loot: object = {}): Promise<void> {
  await page.addInitScript(
    ([mode, loot]) => {
      if (localStorage.getItem('gun-builder.mode')) return;
      localStorage.setItem('gun-builder.mode', JSON.stringify(mode));
      localStorage.setItem('gun-builder.loot', JSON.stringify(loot));
    },
    [mode, { scrap: 0, cores: 0, modules: {}, ...loot }] as const,
  );
  await page.goto('/');
}

test('cores upgrade a legendary, one choice and syllable at a time', async ({ page }) => {
  // One saved before there were upgrades, along with one nobody has.
  await begin(page, 'gear', { cores: 7, scrap: 10_200, legendaries: ['echo-chamber'], traits: { sunheart: ['power'] } });
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await press(page, 'Legendary');
  const name = page.getByTestId('shaped-name');
  await expect(name).toHaveText('Echo chamber');
  await expect(dialog(page).getByRole('button', { name: 'Choose what to improve' })).toBeDisabled();
  await press(page, /^Power/);
  await make(page, 'Echo Ka');
  await expect(name).toHaveText('Echo Ka');
  await expect(page.getByTestId('cores')).toHaveText('5');
  await press(page, /^Cooling/);
  await make(page, 'Echo Kave');
  await expect(page.getByTestId('cores')).toHaveText('1');
  await press(page, /^Speed/);
  await expect(dialog(page).getByRole('button', { name: 'Make it Echo Kavezi' })).toBeDisabled();
  expect(await stored(page)).toMatchObject({ cores: 1, traits: { 'echo-chamber': ['power', 'cooling'] } });

  await page.reload();
  await showInPalette(page, 'Echo Kave');
  await expect(palette(page, 'Echo Kave')).toBeVisible();

  // Starting over takes a second tap, and costs.
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await press(page, 'Legendary');
  await press(page, 'Start over');
  await expect(dialog(page)).toContainText('10,000 scrap, and gives back 3 of the 6 cores it took');
  await press(page, 'Take them off');
  await expect(name).toHaveText('Echo chamber');
  expect(await stored(page)).toMatchObject({ scrap: 200, cores: 4, traits: {} });
});

test('without a legendary, it says where they come from', async ({ page }) => {
  await begin(page, 'gear');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await press(page, 'Legendary');
  await expect(dialog(page)).toContainText('Bosses leave legendary modules');
});

test('the test lab upgrades them for free, straight from the grid', async ({ page }) => {
  await begin(page, 'lab');
  await load(page, 'Sun engine');
  const dps = async () => Number(await page.getByTestId('dps').textContent());
  await expect.poll(dps).toBeGreaterThan(200);
  const before = await dps();
  await module(page, 'Sunheart').tap();
  await page.getByRole('button', { name: 'Details' }).tap();
  await page.getByRole('button', { name: 'Upgrade it' }).tap();
  for (const grown of ['Ka', 'Kaka', 'Kakaka', 'Kakakaka', 'Kakakakaka']) {
    await press(page, /^Power/);
    await make(page, `Sunheart ${grown}`);
  }
  await expect(dialog(page).getByRole('button', { name: /^Make it|^Choose/ })).toHaveCount(0);
  await expect(dialog(page)).toContainText('Adds 50% more charge');
  await press(page, 'Close');
  await expect(page.getByRole('region', { name: 'Selected module' })).toContainText('Sunheart, upgraded 5 times');
  await expect.poll(dps).toBeGreaterThan(before * 1.3);
  await page.reload();
  await expect.poll(dps).toBeGreaterThan(before * 1.3);
});
