import { expect, test } from '@playwright/test';
import { load, module, openRange, playerAt, rangeDps } from './helpers.ts';

test('moves by keyboard and by mouse, while the gun fires by itself', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openRange(page);
  const start = await playerAt(page);
  await expect(page.getByRole('img', { name: 'Move with WASD' })).toBeVisible();
  await expect.poll(() => rangeDps(page)).toBeGreaterThan(20);

  await page.keyboard.down('s');
  await expect.poll(async () => (await playerAt(page)).y).toBeGreaterThan(start.y + 60);
  await page.keyboard.up('s');
  expect((await playerAt(page)).x).toBe(start.x);
  await expect(page.getByRole('img', { name: 'Move with WASD' })).toHaveCount(0);

  const box = (await page.getByTestId('arena').boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 240, box.y + 400);
  await expect.poll(async () => (await playerAt(page)).x).toBeLessThan(start.x - 40);
  await page.mouse.up();
  await expect(page.locator('.stick')).toHaveCount(0);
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
  const charge = async () => Number(await arena.getAttribute('data-charge'));
  await expect.poll(charge, { intervals: [50] }).toBeGreaterThan(0.6);
  expect(await rangeDps(page)).toBe(0);
  await expect.poll(() => rangeDps(page)).toBeGreaterThan(0);
});
