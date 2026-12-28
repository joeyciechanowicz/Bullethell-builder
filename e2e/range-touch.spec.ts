import { expect, test, type Page } from '@playwright/test';
import { Fingers } from './fingers.ts';
import { openRange, playerAt, rangeDps } from './helpers.ts';

const aimed = async (page: Page) => Number(await page.getByTestId('arena').getAttribute('data-aim'));

test('two thumbs move and shoot at the same time', async ({ page }) => {
  await page.goto('/');
  await openRange(page);
  await expect(page.getByText('fires at the nearest enemy')).toBeVisible();
  const start = await playerAt(page);
  const { width, height } = page.viewportSize()!;
  const fingers = await Fingers.on(page);
  const left = { id: 1, x: width * 0.2, y: height * 0.7 };
  const right = { id: 2, x: width * 0.8, y: height * 0.7 };

  await fingers.down(left);
  await fingers.down(left, right);
  await expect(page.locator('.stick')).toHaveCount(2);
  // Resting thumbs move nothing.
  await page.waitForTimeout(300);
  expect(await playerAt(page)).toEqual(start);

  // Back away to the left while firing up and to the right, at the second dummy.
  const back = { ...left, x: left.x - 20 };
  const aim = { ...right, x: right.x + 40, y: right.y - 15 };
  await fingers.move(back, aim);
  await expect.poll(() => aimed(page)).toBe(-21);
  await expect.poll(async () => (await playerAt(page)).x).toBeLessThan(start.x - 10);
  await expect.poll(() => rangeDps(page)).toBeGreaterThan(10);

  // Lifting the moving thumb stops the player but not the gun.
  await fingers.lift(back);
  await expect(page.locator('.stick')).toHaveCount(1);
  await page.waitForTimeout(200);
  const stopped = await playerAt(page);
  await page.waitForTimeout(300);
  expect(await playerAt(page)).toEqual(stopped);
  await fingers.up();
  await expect(page.locator('.stick')).toHaveCount(0);
});

test('the gun fires at the nearest target by itself, until a thumb takes over', async ({ page }) => {
  await page.goto('/');
  await openRange(page);
  await expect.poll(() => rangeDps(page)).toBeGreaterThan(10);
  expect(await aimed(page)).toBe(0);

  const { width, height } = page.viewportSize()!;
  const fingers = await Fingers.on(page);
  const thumb = { id: 1, x: width * 0.8, y: height * 0.7 };
  await fingers.down(thumb);
  await fingers.move({ ...thumb, y: thumb.y - 45 });
  await expect.poll(() => aimed(page)).toBe(-90);
  await fingers.up();
  await expect.poll(() => aimed(page)).toBe(0);
});
