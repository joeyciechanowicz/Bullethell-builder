import { expect, test } from '@playwright/test';
import { cellAt, load, module, openGrid, palette } from './helpers.ts';

test('builds a working shield on its own tab, sharing the suit with the gun', async ({ page }) => {
  await page.goto('/');
  const weight = page.getByRole('group', { name: /^Weight/ });
  await expect(weight).toHaveAccessibleName('Weight: 27 of 40');

  await openGrid(page, 'Shield');
  await expect(page.getByRole('region', { name: 'Shield test' })).toContainText('You have no shield');
  await expect(palette(page, 'Bullet feeder')).toHaveCount(0);
  await expect(palette(page, 'Splitter')).toHaveCount(1);
  await expect(weight).toHaveAccessibleName('Weight: 27 of 40');

  const place = async (name: string, x: number, y: number) => {
    await palette(page, name).click();
    const at = await cellAt(page, x, y);
    await page.mouse.click(at.x, at.y);
    await expect(module(page, name)).toHaveCount(1);
    await page.keyboard.press('Escape');
  };
  await place('Collector', 2, 4.5);
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText('Nothing absorbs or reflects hits');
  await expect(page.getByTestId('blocked')).toHaveText('0%');
  await place('Absorber', 1.5, 3);
  await expect(page.getByRole('list', { name: 'Problems' })).toHaveCount(0);
  await expect(page.getByTestId('blocked')).toHaveText(/[1-9]\d%/);
  await expect(weight).toHaveAccessibleName('Weight: 36 of 40');

  // The gun counts towards the limit too.
  await palette(page, 'Reflector').click();
  const free = await cellAt(page, 4.5, 2);
  await page.mouse.click(free.x, free.y);
  await expect(page.getByRole('status')).toHaveText('Needs 43 weight; your suit carries 40');
  await page.keyboard.press('Escape');

  // Each grid has its own history, and both are kept.
  await openGrid(page, 'Gun');
  await expect(module(page, 'Explosion generator')).toHaveCount(1);
  await expect(palette(page, 'Collector')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.reload();
  await openGrid(page, 'Shield');
  await expect(module(page, 'Absorber')).toHaveCount(1);
});

test('keeps guns and shields apart when saving and sharing', async ({ page }) => {
  await page.goto('/');
  await openGrid(page, 'Shield');
  await load(page, 'Split shield');
  await expect(page.getByRole('status')).toContainText('and the suit it needs');
  await expect(page.getByRole('list', { name: 'Problems' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Builds' }).click();
  await page.getByLabel('Name for this shield').fill('Mine');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Delete Mine' })).toBeVisible();
  const code = await page.getByLabel('Code for this shield').inputValue();
  await page.getByRole('button', { name: 'Close' }).click();

  await openGrid(page, 'Gun');
  await page.getByRole('button', { name: 'Builds' }).click();
  await expect(page.getByRole('button', { name: 'Delete Mine' })).toHaveCount(0);
  await page.getByLabel('Paste a gun code').fill(code);
  await page.getByRole('button', { name: 'Load', exact: true }).last().click();
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('That code is for a shield. Load it from the shield tab.');
});

test('a shield is worn in a fight, and the result says what it blocked', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await openGrid(page, 'Shield');
  await load(page, 'Basic shield');
  await page.getByRole('button', { name: 'Fight a horde' }).click();
  await page.getByRole('button', { name: 'Swarm' }).click();
  await page.getByRole('button', { name: /^Fight \d/ }).click();
  await expect(page.getByRole('group', { name: /^Shield: \d+%/ })).toBeVisible();
  // Standing still, so the swarm soon wins.
  const fight = page.getByRole('region', { name: 'Result' }).getByLabel('The fight');
  await expect(fight).toContainText(/Shield blocked[1-9]\d?%/, { timeout: 60_000 });
});
