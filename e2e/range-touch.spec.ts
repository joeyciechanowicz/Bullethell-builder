import { expect, test } from '@playwright/test';
import { Fingers } from './fingers.ts';
import { openRange, playerAt, rangeDps } from './helpers.ts';

for (const [hand, side] of [['left', 0.2], ['right', 0.8]] as const) {
  test(`a ${hand} thumb moves while the gun fires by itself`, async ({ page }) => {
    await page.goto('/');
    await openRange(page);
    await expect(page.getByRole('img', { name: 'Hold and push to move' })).toBeVisible();
    await expect.poll(() => rangeDps(page)).toBeGreaterThan(10);
    const start = await playerAt(page);
    const { width, height } = page.viewportSize()!;
    const fingers = await Fingers.on(page);
    const thumb = { id: 1, x: width * side, y: height * 0.7 };

    // A resting thumb does nothing, and a second one is ignored.
    await fingers.down(thumb);
    const other = { id: 2, x: width * (1 - side), y: height * 0.7 };
    await fingers.down(thumb, other);
    await fingers.move(thumb, { ...other, y: other.y - 45 });
    await expect(page.locator('.stick')).toHaveCount(1);
    await page.waitForTimeout(300);
    expect(await playerAt(page)).toEqual(start);
    await fingers.lift(other);

    await fingers.move({ ...thumb, x: thumb.x - 45 });
    await expect.poll(async () => (await playerAt(page)).x).toBeLessThan(start.x - 10);
    await fingers.up();
    await expect(page.locator('.stick')).toHaveCount(0);
    await page.waitForTimeout(200);
    const stopped = await playerAt(page);
    await page.waitForTimeout(300);
    expect(await playerAt(page)).toEqual(stopped);
  });
}
