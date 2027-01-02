import { expect, test, type Page } from '@playwright/test';
import { cellAt, dps, load, module, openEmpty, palette } from './helpers.ts';

async function drag(page: Page, name: string, x: number, y: number, turns = 0): Promise<void> {
  await palette(page, name).hover();
  await page.mouse.down();
  const to = await cellAt(page, x, y);
  await page.mouse.move(to.x - 30, to.y - 20);
  for (let i = 0; i < turns; i++) await page.keyboard.press('r');
  await page.mouse.move(to.x, to.y, { steps: 3 });
  await page.mouse.up();
}

test('builds a working gun from an empty grid by dragging', async ({ page }) => {
  await openEmpty(page);
  await drag(page, 'Bullet feeder', 1, 5.5, 1);
  await drag(page, 'Left-turn conduit', 2.5, 5.5, 1);
  await drag(page, 'Explosion generator', 3, 4);
  await drag(page, 'Accelerator', 2.5, 2);
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText('This gun has no barrel');
  await drag(page, 'Scatter muzzle', 2.5, 0.5);
  await expect(page.getByRole('list', { name: 'Problems' })).toHaveCount(0);
  await expect.poll(() => dps(page)).toBeGreaterThan(50);
});

test('places by clicking the list, then the grid', async ({ page }) => {
  await openEmpty(page);
  await palette(page, 'Radiator').click();
  const a = await cellAt(page, 1.5, 1);
  const b = await cellAt(page, 4.5, 3);
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);
  await expect(module(page, 'Radiator')).toHaveCount(2);
});

test('says why a module cannot be placed, and leaves the gun alone', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Simple repeater'); // Its notice must not hide the reason.
  await palette(page, 'Radiator').hover();
  await page.mouse.down();
  const taken = await cellAt(page, 3.5, 4);
  await page.mouse.move(taken.x, taken.y, { steps: 3 });
  await expect(page.getByTestId('ghost')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByRole('status')).toHaveText('Explosion generator is in the way');
  await page.mouse.up();
  await expect(module(page, 'Radiator')).toHaveCount(0);
});

test('enforces the suit weight limit', async ({ page }) => {
  await page.goto('/');
  await drag(page, 'Explosion generator', 5, 2);
  await drag(page, 'Bullet feeder', 0.5, 1);
  await expect(page.getByRole('status')).toHaveText('Needs 49 weight; your suit carries 45');
  await expect(module(page, 'Bullet feeder')).toHaveCount(1);
});

test('cooling the starter gun raises its damage, and undo takes it back', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Simple repeater');
  await expect.poll(() => dps(page)).toBeLessThan(100);
  const before = await dps(page);
  await drag(page, 'Radiator', 5.5, 4);
  await expect.poll(() => dps(page)).toBeGreaterThan(before * 1.3);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => dps(page)).toBe(before);
  await page.keyboard.press('Control+Shift+z');
  await expect(module(page, 'Radiator')).toHaveCount(1);
});

test('selects on a quick click, then moves, turns and removes', async ({ page }) => {
  await page.goto('/');
  await module(page, 'Scatter muzzle').click();
  await expect(page.getByRole('region', { name: 'Selected module' })).toContainText('Scatter muzzle');
  await page.keyboard.press('ArrowRight');
  await expect(module(page, 'Scatter muzzle')).toHaveAccessibleName(/column 5, row 1/);
  await module(page, 'Accelerator').click();
  await page.getByRole('button', { name: 'Rotate' }).click();
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText('Accelerator has nothing feeding it');

  // Dropping a placed module on the list removes it.
  await module(page, 'Accelerator').hover();
  await page.mouse.down();
  await page.mouse.move(100, 300, { steps: 4 });
  await expect(page.getByText('Drop here to remove')).toBeVisible();
  await page.mouse.up();
  await expect(module(page, 'Accelerator')).toHaveCount(0);
});

test('works with the keyboard alone', async ({ page }) => {
  await openEmpty(page);
  await palette(page, 'Bullet feeder').focus();
  await page.keyboard.press('Enter');
  await expect(module(page, 'Bullet feeder')).toHaveAccessibleName(/column 1, row 1/);
  await page.keyboard.press('ArrowDown');
  await expect(module(page, 'Bullet feeder')).toHaveAccessibleName(/column 1, row 2/);
  await page.keyboard.press('Delete');
  await expect(module(page, 'Bullet feeder')).toHaveCount(0);
});

test('gate settings change how a loop behaves', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Cooled loop');
  await expect(page.getByRole('status')).toContainText('and the suit and grid it needs');
  await expect.poll(() => dps(page)).toBeGreaterThan(150);
  await module(page, 'Gate').click();
  await expect(page.getByText('Released packets go right; the rest go down.')).toBeVisible();
  await page.getByRole('button', { name: 'Swap exits' }).click();
  await expect(page.getByText('Released packets go down; the rest go right.')).toBeVisible();
  await expect.poll(() => dps(page)).toBeLessThan(150);
  await page.getByLabel('Release at charge').fill('0');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Release at charge')).toHaveValue('60');
});

test('keeps work after a reload, and saves, shares and loads guns', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Burner');
  await page.reload();
  await expect(module(page, 'Igniter')).toHaveCount(1);

  await page.getByRole('button', { name: 'Builds' }).click();
  await page.getByLabel('Name for this gun').fill('My burner');
  await page.getByRole('button', { name: 'Save' }).click();
  const code = await page.getByLabel('Code for this gun').inputValue();
  await page.getByRole('button', { name: 'Load Empty grid' }).click();
  await expect(module(page, 'Igniter')).toHaveCount(0);

  await page.reload();
  await load(page, 'My burner');
  await expect(module(page, 'Igniter')).toHaveCount(1);
  await load(page, 'Empty grid');

  await page.getByRole('button', { name: 'Builds' }).click();
  await page.getByLabel('Paste a gun code').fill('nonsense');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('status')).toContainText("isn't a gun");
  await page.getByLabel('Paste a gun code').fill(code);
  await page.keyboard.press('Enter');
  await expect(module(page, 'Igniter')).toHaveCount(1);
});

test('lowering the suit below the gun is flagged, not blocked', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Cooled loop');
  await page.getByRole('button', { name: 'Upgrades' }).click();
  await page.getByRole('button', { name: 'Early game' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText('Too heavy for this suit');
  await module(page, 'Coolant pump').click();
  await page.keyboard.press('Delete');
  await expect(module(page, 'Coolant pump')).toHaveCount(0);
});

test('zooms with the wheel and fits again', async ({ page }) => {
  await page.goto('/');
  const at = await cellAt(page, 4, 3);
  await page.mouse.move(at.x, at.y);
  const width = async () => (await module(page, 'Explosion generator').boundingBox())!.width;
  const before = await width();
  await page.mouse.wheel(0, -500);
  await expect.poll(width).toBeGreaterThan(before * 1.5);
  await page.getByRole('button', { name: 'Fit' }).click();
  await expect.poll(width).toBeCloseTo(before, 0);
});

test('a bigger grid gives more room, and is remembered', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Simple repeater');
  const grid = page.getByRole('group', { name: 'Gun grid' });
  const open = () => page.getByRole('button', { name: 'Upgrades' }).click();
  const close = async () => {
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await open();
  const gunGrids = page.getByRole('group', { name: 'Gun grid' }).last();
  await expect(gunGrids.getByRole('button', { name: '6 × 6' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Late game' }).click();
  await expect(page.getByRole('button', { name: '10 × 8' })).toHaveAttribute('aria-pressed', 'true');
  await close();

  await drag(page, 'Radiator', 9.5, 7);
  await expect(module(page, 'Radiator')).toHaveAccessibleName(/column 10, row 7/);
  await page.reload();
  await expect(module(page, 'Radiator')).toHaveAccessibleName(/column 10, row 7/);

  // The gun now covers too much to go back, until that radiator is gone.
  await open();
  await expect(gunGrids.getByRole('button', { name: '6 × 6' })).toBeDisabled();
  await expect(page.getByText("so it won't fit a smaller grid")).toBeVisible();
  await close();
  await module(page, 'Radiator').click();
  await page.keyboard.press('Delete');
  await open();
  await gunGrids.getByRole('button', { name: '6 × 6' }).click();
  await close();
  await expect(grid.locator('.grid-floor')).toHaveAttribute('width', '240');
  await page.keyboard.press('Control+z');
  await expect(grid.locator('.grid-floor')).toHaveAttribute('width', '400');
});

test('a double click turns a module once', async ({ page }) => {
  await page.goto('/');
  const accelerator = module(page, 'Accelerator');
  const lying = async () => {
    const { width, height } = (await accelerator.boundingBox())!;
    return width > height;
  };
  expect(await lying()).toBe(false);
  await accelerator.dblclick();
  await expect.poll(lying).toBe(true);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(lying).toBe(false);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  // Two separate clicks only select.
  await accelerator.click();
  await page.waitForTimeout(500);
  await accelerator.click();
  await page.waitForTimeout(100);
  expect(await lying()).toBe(false);
});
