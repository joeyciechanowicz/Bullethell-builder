import { expect, test, type Page } from '@playwright/test';
import { cellAt, load, module, openGrid, palette, showInPalette } from './helpers.ts';

// A new player, with nothing stored.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

const stars = (page: Page, name: string) => showInPalette(page, name).then((item) => item.locator('.stars'));
const message = (page: Page) => page.getByRole('status');

async function switchTo(page: Page, place: 'My gear' | 'Test lab'): Promise<void> {
  await page.getByRole('button', { name: 'Builds' }).tap();
  await page.getByRole('button', { name: place }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function put(page: Page, name: string, x: number, y: number): Promise<void> {
  await (await showInPalette(page, name)).tap();
  const at = await cellAt(page, x, y);
  await page.touchscreen.tap(at.x, at.y);
}

async function takeOff(page: Page, name: string): Promise<void> {
  await module(page, name).first().tap();
  await page.getByRole('button', { name: 'Remove' }).tap();
}

test('a new player has a working gun and shield, and only the modules they own', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('dps')).toHaveText('122');
  await expect(module(page, 'Accelerator')).toHaveCount(1);
  await expect(await stars(page, 'Explosion generator')).toContainText('1★');
  await expect(palette(page, 'Resonator')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Effects' })).toHaveCount(0);
  // Conduits can't be upgraded.
  await expect(await stars(page, 'Conduit')).toHaveCount(0);
  await openGrid(page, 'Shield');
  await expect(module(page, 'Collector')).toHaveCount(1);
});

test('tapping a module says what it does, in the list and on the grid', async ({ page }) => {
  await page.goto('/');
  const item = await showInPalette(page, 'Radiator');
  await item.tap();
  await expect(message(page)).toHaveText(/Vents heat from whatever it touches/);
  // Its numbers too, before it is placed.
  await page.getByRole('button', { name: 'Details' }).tap();
  const details = page.getByRole('region', { name: 'Selected module' });
  await expect(details).toContainText('Radiator');
  await expect(details).toContainText('Tap the grid to place it');
  await page.getByRole('button', { name: 'Modules', exact: true }).tap();
  await item.tap();
  await expect(message(page)).toHaveText('');

  await module(page, 'Explosion generator').tap();
  await expect(details).toContainText('Adds 20 charge. Runs very hot');
  await expect(item).toBeHidden();
  // Tapping beside it brings the list back, and placing something keeps it there.
  const beside = await cellAt(page, 0.5, 0.5);
  await page.touchscreen.tap(beside.x, beside.y);
  await expect(item).toBeVisible();
  await takeOff(page, 'Accelerator');
  await put(page, 'Radiator', 0.5, 1);
  await expect(module(page, 'Radiator')).toHaveCount(2);
  await expect(item).toBeVisible();
});

test('a module can be placed as often as it fits, on the gun and the shield', async ({ page }) => {
  await page.goto('/');
  await takeOff(page, 'Accelerator');
  await put(page, 'Radiator', 0.5, 1);
  await expect(module(page, 'Radiator')).toHaveCount(2);
  // It stays ready to place, and only the suit's limits are in the way.
  const at = await cellAt(page, 4.5, 1);
  await page.touchscreen.tap(at.x, at.y);
  await expect(message(page)).toContainText('your suit carries 45');
  await page.evaluate(() => {
    localStorage.setItem('gun-builder.loot', JSON.stringify({ modules: {}, suit: { weight: 10 } }));
  });
  await page.reload();
  await put(page, 'Radiator', 4.5, 1);
  await expect(module(page, 'Radiator')).toHaveCount(3);
  await openGrid(page, 'Shield');
  await expect(module(page, 'Radiator')).toHaveCount(1);
  await put(page, 'Radiator', 4.5, 1);
  await expect(module(page, 'Radiator')).toHaveCount(2);
});

test('ready-made builds say what is missing, until you find it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Builds' }).tap();
  const burner = page.getByRole('listitem').filter({ hasText: 'Burner' });
  await expect(burner).toContainText('Still to find: Igniter');
  await expect(burner.getByRole('button')).toBeDisabled();
  await page.evaluate(() => {
    localStorage.setItem('gun-builder.loot', JSON.stringify({ modules: { igniter: { epic: 1 } } }));
  });
  await page.reload();
  await load(page, 'Burner');
  await expect(module(page, 'Igniter')).toHaveCount(1);
});

test('the test lab has everything, and keeps its work apart from your gear', async ({ page }) => {
  await page.goto('/');
  await takeOff(page, 'Accelerator');
  await switchTo(page, 'Test lab');
  await expect(module(page, 'Accelerator')).toHaveCount(1);
  await expect(await stars(page, 'Resonator')).toContainText('1★');
  await load(page, 'Twin charge');
  await page.reload();
  await expect(module(page, 'Explosion generator')).toHaveCount(2);

  await page.getByRole('button', { name: 'Practice' }).tap();
  await expect(page.getByRole('dialog')).toContainText('nothing you find is kept');
  await page.getByRole('button', { name: 'Close' }).tap();
  await switchTo(page, 'My gear');
  await expect(module(page, 'Accelerator')).toHaveCount(0);
  await expect(module(page, 'Explosion generator')).toHaveCount(1);
});

test('work and loot from before there was gear are kept', async ({ page }) => {
  await page.goto('/');
  await switchTo(page, 'Test lab');
  await load(page, 'Twin charge');
  await page.evaluate(() => {
    localStorage.removeItem('gun-builder.mode');
    localStorage.removeItem('gun-builder.gear');
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 5, cores: 0, modules: { gate: { common: 1, rare: 0, epic: 0 } }, wanted: null }));
  });
  await page.reload();
  await expect(message(page)).toContainText('Your earlier builds are in the test lab');
  await expect(await stars(page, 'Gate')).toContainText('1★');
  await expect(module(page, 'Bullet feeder')).toHaveCount(1);
  await switchTo(page, 'Test lab');
  await expect(module(page, 'Explosion generator')).toHaveCount(2);
});
