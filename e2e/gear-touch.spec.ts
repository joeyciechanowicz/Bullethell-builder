import { expect, test, type Page } from '@playwright/test';
import { cellAt, load, module, openGrid, palette, showInPalette } from './helpers.ts';

// A new player, with nothing stored.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

const left = (page: Page, name: string) => showInPalette(page, name).then((item) => item.locator('.left'));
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
  await expect(page.getByTestId('dps')).toHaveText('74');
  await expect(module(page, 'Accelerator')).toHaveCount(1);
  await expect(await left(page, 'Explosion generator')).toContainText('1');
  await expect(await left(page, 'Accelerator')).toContainText('0');
  await expect(palette(page, 'Resonator')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Effects' })).toHaveCount(0);
  // Conduits never run out, so they show no number.
  await expect(await left(page, 'Conduit')).toHaveCount(0);
  await openGrid(page, 'Shield');
  await expect(module(page, 'Collector')).toHaveCount(1);
});

test('a module in use has to come off before it can go elsewhere', async ({ page }) => {
  await page.goto('/');
  await (await showInPalette(page, 'Accelerator')).tap();
  await expect(message(page)).toHaveText('Your only Accelerator is in use');
  await takeOff(page, 'Accelerator');
  await expect(await left(page, 'Accelerator')).toContainText('1');

  // Off the gun and onto the shield, so the gun can't have it back.
  await put(page, 'Radiator', 0.5, 1);
  await expect(module(page, 'Radiator')).toHaveCount(1);
  await expect(await left(page, 'Radiator')).toContainText('0');
  await takeOff(page, 'Radiator');
  await openGrid(page, 'Shield');
  await put(page, 'Radiator', 4.5, 1);
  await expect(module(page, 'Radiator')).toHaveCount(2);
  await openGrid(page, 'Gun');
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(message(page)).toHaveText("Can't undo. Needs 1 more Radiator");
  await expect(module(page, 'Radiator')).toHaveCount(0);
});

test('ready-made builds say what is missing, until you find it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Builds' }).tap();
  const burner = page.getByRole('listitem').filter({ hasText: 'Burner' });
  await expect(burner).toContainText('Needs 1 more Igniter');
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
  await expect((await showInPalette(page, 'Resonator')).locator('.left')).toHaveCount(0);
  await load(page, 'Twin charge');
  await page.reload();
  await expect(module(page, 'Explosion generator')).toHaveCount(2);

  await page.getByRole('button', { name: 'Practice' }).tap();
  await expect(page.getByRole('dialog')).toContainText('Nothing you find is kept');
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
  await expect(await left(page, 'Gate')).toContainText('1');
  await expect(module(page, 'Bullet feeder')).toHaveCount(1);
  await switchTo(page, 'Test lab');
  await expect(module(page, 'Explosion generator')).toHaveCount(2);
});
