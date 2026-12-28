import { expect, test } from '@playwright/test';
import { load, module, openRange, playerAt, rangeDps } from './helpers.ts';

test('moves with the keyboard and hits what the mouse aims at', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openRange(page);
  const start = await playerAt(page);
  await expect(page.getByText('WASD to move')).toBeVisible();

  // Aim away from every dummy first: nothing should be hit.
  const box = (await page.getByTestId('arena').boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByText('WASD to move')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await rangeDps(page)).toBe(0);

  // The first dummy is straight to the right of where the player starts.
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2);
  await expect.poll(() => rangeDps(page)).toBeGreaterThan(20);
  await page.mouse.up();

  await page.keyboard.down('s');
  await expect.poll(async () => (await playerAt(page)).y).toBeGreaterThan(start.y + 60);
  await page.keyboard.up('s');
  expect((await playerAt(page)).x).toBe(start.x);
  expect(errors).toEqual([]);
});

test('reset starts over, and leaving returns to an unchanged gun', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Burner');
  await module(page, 'Igniter').focus(); // Focusing selects it.
  for (let visit = 0; visit < 3; visit++) {
    await openRange(page);
    const start = await playerAt(page);
    await page.keyboard.down('d');
    await expect.poll(async () => (await playerAt(page)).x).toBeGreaterThan(start.x + 40);
    await page.keyboard.up('d');
    // These edit the gun in the builder, so they must do nothing here.
    await page.keyboard.press('r');
    await page.keyboard.press('Delete');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect.poll(async () => (await playerAt(page)).x).toBe(start.x);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('region', { name: 'Firing range' })).toHaveCount(0);
  }
  await expect(module(page, 'Igniter')).toHaveAccessibleName(/column 3, row 2/);
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('a slow gun shows how long until it fires', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Cooled loop');
  await openRange(page);
  const arena = page.getByTestId('arena');
  const box = (await arena.boundingBox())!;
  await expect(arena).toHaveAttribute('data-charge', '');
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2);
  await page.mouse.down();
  const charge = async () => Number(await arena.getAttribute('data-charge'));
  await expect.poll(charge, { intervals: [50] }).toBeGreaterThan(0.6);
  expect(await rangeDps(page)).toBe(0);
  await expect.poll(() => rangeDps(page)).toBeGreaterThan(0);
});
