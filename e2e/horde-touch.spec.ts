import { expect, test } from '@playwright/test';
import { Fingers } from './fingers.ts';
import { playerAt } from './helpers.ts';

// Whole fights are played here, and a machine without a graphics card plays them slowly.
test.setTimeout(90_000);
const FIGHT = { timeout: 60_000 };

for (const [name, size] of Object.entries({ upright: { width: 375, height: 708 }, sideways: { width: 667, height: 330 } })) {
  test(`a horde can be fought with one thumb on a small phone held ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByRole('button', { name: 'Test fire' }).tap();
    await page.getByRole('region', { name: 'Firing range' }).getByRole('button', { name: 'Fight a horde' }).tap();
    await page.getByRole('slider', { name: 'Swarmers' }).fill('400');
    const go = page.getByRole('button', { name: 'Fight 4' });
    await expect(go).toBeInViewport({ ratio: 1 });
    await go.tap();
    await page.locator('[data-testid=arena][data-player]').waitFor();
    const start = await playerAt(page);
    const fingers = await Fingers.on(page);
    // One thumb is enough: the gun picks its own targets.
    const move = { id: 1, x: size.width * 0.2, y: size.height * 0.75 };
    await fingers.down(move);
    await fingers.move({ ...move, x: move.x + 45 });
    await expect.poll(async () => (await playerAt(page)).x).toBeGreaterThan(start.x + 40);
    await fingers.up();

    const result = page.getByRole('region', { name: 'Result' });
    await expect(result).toBeVisible(FIGHT);
    await expect(result.getByText(/^[1-9]\d* of 4\d\d$/)).toBeVisible();
    await expect(result.getByRole('button', { name: 'Fight again' })).toBeInViewport({ ratio: 1 });
    await result.getByRole('button', { name: 'Fight again' }).tap();
    await expect(result).toHaveCount(0);
  });
}
