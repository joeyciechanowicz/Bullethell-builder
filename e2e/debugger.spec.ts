import { expect, test } from '@playwright/test';
import { debugTime, load, openDebugger } from './helpers.ts';

test('plays, pauses, and steps both ways', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch it run' }).click();
  await expect.poll(() => debugTime(page)).toBeGreaterThan(0.1);
  await page.keyboard.press('Space');
  const tick = async () => Math.round((await debugTime(page)) * 60);
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  const paused = await tick();
  await page.waitForTimeout(200);
  expect(await tick()).toBe(paused);

  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Step', exact: true }).click();
  await expect.poll(tick).toBe(paused + 3);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(tick).toBe(paused + 2);
});

test('leads from a problem to its cause', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Simple repeater');
  const debug = await openDebugger(page);
  await debug.getByRole('button', { name: /^Jam: Explosion generator is overheated/ }).click();
  const chosen = debug.getByRole('region', { name: 'Selected module' });
  await expect(chosen).toContainText('Explosion generator');
  await expect(chosen).toContainText('Shut down until it cools to 40%');
  // The module before it says what it is waiting for.
  await debug.getByRole('button', { name: 'Left-turn conduit' }).click();
  await expect(chosen).toContainText("Can't pass its packet on: Explosion generator is overheated");
  await page.keyboard.press('Escape');
  await expect(debug).toHaveCount(0);
});

test('follows a packet from feeder to barrel', async ({ page }) => {
  await page.goto('/');
  await load(page, 'Cooled loop');
  const debug = await openDebugger(page);
  await debug.getByLabel('Time').fill('0');
  await expect(debug.getByText('Not made yet')).toBeVisible();
  const next = debug.getByRole('button', { name: 'Run to its next module' });
  await debug.getByRole('button', { name: 'Step', exact: true }).click();
  const history = debug.getByRole('list', { name: /History/ });
  await expect(history).toContainText('new slug');
  while (await next.isVisible()) await next.click();
  await expect(history.getByText('Fired')).toBeVisible();
  // It takes three laps to reach the gate's 60 charge.
  await expect(history.getByText('Explosion generator')).toHaveCount(3);
  await debug.getByRole('button', { name: 'Follow a new packet' }).click();
  await expect(history.getByText('Fired')).toHaveCount(0);
});

test('a gun with nothing wrong says so, and the slider reaches the end', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await load(page, 'Cooled loop');
  const debug = await openDebugger(page);
  await expect(debug.getByText('Nothing goes wrong')).toBeVisible();
  await debug.getByLabel('Time').press('End');
  await expect.poll(() => debugTime(page)).toBe(30);
  await expect(debug.getByRole('button', { name: 'Step', exact: true })).toBeDisabled();
  await debug.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => debugTime(page)).toBeLessThan(5);
  expect(errors).toEqual([]);
});
