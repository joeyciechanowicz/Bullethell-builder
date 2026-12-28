import { expect, test } from '@playwright/test';
import { debugTime } from './helpers.ts';

test('works by touch, with everything big enough to press', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch it run' }).tap();
  await page.getByRole('button', { name: 'Pause' }).tap();
  const debug = page.getByRole('region', { name: 'Debugger' });
  const time = await debugTime(page);
  await debug.getByRole('button', { name: 'Step', exact: true }).tap();
  await expect.poll(() => debugTime(page)).toBeGreaterThan(time);

  await debug.getByRole('button', { name: 'Accelerator' }).tap();
  await expect(debug.getByRole('region', { name: 'Selected module' })).toContainText('Accelerator');
  for (const control of await debug.locator('button, input, select').all()) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  }
  // The grid must not be squeezed out by the panel.
  const grid = (await debug.locator('.grid-floor').boundingBox())!;
  expect(grid.width / 8).toBeGreaterThan(34);
});
