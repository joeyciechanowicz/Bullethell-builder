import { expect, test, type Page } from '@playwright/test';
import { module } from './helpers.ts';

// Whole fights are played here, and a machine without a graphics card plays them slowly.
test.setTimeout(90_000);
const FIGHT = { timeout: 60_000 };

const setNumber = (page: Page, name: string, value: number) => page.getByRole('slider', { name }).fill(String(value));
const left = async (page: Page) => Number(await page.getByTestId('left').textContent());

test('a horde can be chosen, fought and cleared, then fought again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Fight a horde' }).click();
  await page.getByRole('button', { name: 'Swarm', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fight 140' })).toBeVisible();
  await setNumber(page, 'Swarmers', 0);
  await expect(page.getByRole('button', { name: 'Add some enemies first' })).toBeDisabled();
  await setNumber(page, 'Swarmers', 2);
  await setNumber(page, 'Toughness', 0.5);
  await page.getByRole('button', { name: 'Fight 2' }).click();
  await page.locator('[data-testid=arena][data-player]').waitFor();
  expect(await left(page)).toBe(2);

  // Sweeps all the way round, as the swarmers can come from anywhere.
  const box = (await page.getByTestId('arena').boundingBox())!;
  const result = page.getByRole('region', { name: 'Result' });
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2);
  await page.mouse.down();
  for (let turn = 0; !(await result.isVisible()); turn += 0.5) {
    await page.mouse.move(box.x + box.width / 2 + Math.cos(turn) * 150, box.y + box.height / 2 + Math.sin(turn) * 150);
    await page.waitForTimeout(60);
  }
  await page.mouse.up();
  await expect(result).toContainText('Horde cleared');
  await expect(result).toContainText('2 of 2');

  await result.getByRole('button', { name: 'Fight again' }).click();
  await expect(result).toHaveCount(0);
  await expect.poll(() => left(page)).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Horde fight' })).toHaveCount(0);
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(module(page, 'Explosion generator')).toBeVisible();
  expect(errors).toEqual([]);
});

test('losing says so, and the horde is remembered', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Test fire' }).click();
  await page.getByRole('button', { name: 'Fight a horde' }).last().click();
  await setNumber(page, 'Swarmers', 400);
  await setNumber(page, 'Shooters', 0);
  await setNumber(page, 'Brutes', 0);
  await page.getByRole('button', { name: 'Fight 400' }).click();
  // Standing still while holding Space, and letting go only once it is over.
  await page.locator('[data-testid=arena][data-player]').waitFor();
  await page.keyboard.down('Space');
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toContainText('You were overwhelmed', FIGHT);
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(result).toBeVisible();

  await result.getByRole('button', { name: 'Change horde' }).click();
  await expect(page.getByRole('slider', { name: 'Swarmers' })).toHaveValue('400');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button', { name: 'Fight a horde' }).click();
  await expect(page.getByRole('slider', { name: 'Swarmers' })).toHaveValue('400');
});
