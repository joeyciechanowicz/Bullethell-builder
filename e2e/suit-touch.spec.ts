import { expect, test, type Page } from '@playwright/test';
import { cellAt, hold, load, module, openGrid, showInPalette } from './helpers.ts';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

const stored = (page: Page, key: string) => page.evaluate((key) => JSON.parse(localStorage.getItem(`gun-builder.${key}`) ?? 'null'), key);
const dialog = (page: Page) => page.getByRole('dialog');
const buy = (page: Page, part: string) => dialog(page).getByRole('button', { name: `Upgrade ${part}` });
const weight = (page: Page, text: string) => page.getByRole('group', { name: `Weight: ${text}` });

async function begin(page: Page, loot: object): Promise<void> {
  await page.addInitScript((loot) => {
    localStorage.getItem('gun-builder.loot') ?? localStorage.setItem('gun-builder.loot', JSON.stringify(loot));
  }, { scrap: 0, cores: 0, modules: {}, suit: {}, ...loot });
  await page.goto('/');
}

async function openSuit(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await dialog(page).getByRole('button', { name: /^Suit/ }).tap();
}

test('scrap buys a better suit and a bigger grid', async ({ page }) => {
  await begin(page, { scrap: 750 });
  await expect(weight(page, '45 of 45')).toBeVisible();
  await openSuit(page);
  await expect(dialog(page).getByRole('slider')).toHaveCount(0);
  await hold(page, buy(page, 'Weight limit'), 900);
  await expect(page.getByTestId('scrap')).toHaveText('670');
  await expect(buy(page, 'Weight limit')).toContainText('160');
  await hold(page, buy(page, 'Gun grid'), 900);
  await expect(page.getByTestId('scrap')).toHaveText('70');
  await expect(buy(page, 'Gun grid')).toBeDisabled();
  for (const price of ['2,500 scrap', '3 cores']) await expect(buy(page, 'Gun grid').getByLabel(price)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(weight(page, '45 of 55')).toBeVisible();
  const columns = () => page.locator('.grid-floor').getAttribute('width');
  expect(Number(await columns()) / 40).toBe(8);

  await page.reload();
  await expect(weight(page, '45 of 55')).toBeVisible();
  expect(Number(await columns()) / 40).toBe(8);
  expect(await stored(page, 'loot')).toMatchObject({ scrap: 70, suit: { weight: 1, gun: 1, shield: 0 } });
});

test('ready-made builds say what suit they need, and never bring one along', async ({ page }) => {
  await begin(page, { modules: { splitter: { grade: 0, spare: 0 }, merger: { grade: 0, spare: 0 }, gate: { grade: 0, spare: 0 } } });
  await page.getByRole('button', { name: 'Builds' }).tap();
  const loop = page.getByRole('listitem').filter({ hasText: 'Cooled loop' });
  await expect(loop).toContainText('Needs 8 × 6 grid, weight limit 55');
  await expect(loop.getByRole('button')).toBeDisabled();
  await page.getByRole('button', { name: 'Close' }).tap();
  await load(page, 'Simple repeater');
  // Once the message about loading it makes way.
  await expect(weight(page, '41 of 45')).toBeVisible({ timeout: 8000 });
});

test('a bigger grid makes room for builds that needed it', async ({ page }) => {
  await begin(page, { suit: { gun: 1, weight: 1 }, modules: { merger: { grade: 0, spare: 0 }, gate: { grade: 0, spare: 0 } } });
  await page.getByRole('button', { name: 'Builds' }).tap();
  const loop = page.getByRole('listitem').filter({ hasText: 'Cooled loop' });
  await expect(loop).toContainText('Missing: Coolant pump');
  await expect(loop).not.toContainText('Needs');
});

test('nobody sets out over the limit', async ({ page }) => {
  await begin(page, { modules: { splitter: { grade: 0, spare: 0 } } });
  // Heavier than the suit, but not by itself, so it can be loaded and trimmed.
  await load(page, 'Twin charge');
  await page.getByRole('button', { name: 'Explore' }).tap();
  const out = dialog(page).getByRole('button', { name: 'Set out' });
  await expect(dialog(page).getByRole('alert')).toContainText('Over your weight and power limit');
  await expect(out).toBeDisabled();
  await page.getByRole('button', { name: 'Close' }).tap();
  await openGrid(page, 'Suit');
  await load(page, 'Empty grid');
  await page.getByRole('button', { name: 'Explore' }).tap();
  await expect(out).toBeEnabled();
});

test('gear from when suits were free is kept, and what no longer fits is under Builds', async ({ page }) => {
  // Built in the lab, then worn as gear with a suit nobody paid for.
  await page.addInitScript(() => localStorage.getItem('gun-builder.mode') ?? localStorage.setItem('gun-builder.mode', '"lab"'));
  await page.goto('/');
  await load(page, 'Cooled loop');
  await page.evaluate(() => {
    localStorage.setItem('gun-builder.gear', localStorage.getItem('gun-builder.work')!);
    localStorage.setItem('gun-builder.mode', '"gear"');
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 77, cores: 3, modules: { gate: { grade: 2, spare: 1 } }, legendaries: ['sunheart'], started: true }));
  });
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Old gun moved to Builds');
  await expect(module(page, 'Accelerator')).toHaveCount(1);
  await page.getByRole('button', { name: 'Builds' }).tap();
  await expect(page.getByRole('listitem').filter({ hasText: 'Old gun' })).toContainText('Needs 8 × 6 grid');
  await page.getByRole('button', { name: 'Close' }).tap();
  await openSuit(page);
  await expect(page.getByTestId('scrap')).toHaveText('77');
  await expect(page.getByTestId('cores')).toHaveText('3');
  // Only moved once.
  await page.reload();
  await expect(module(page, 'Accelerator')).toHaveCount(1);
  expect(await stored(page, 'saved')).toHaveLength(1);
});

test('a build that is too heavy is still there after a reload, for a new player too', async ({ page }) => {
  await page.goto('/');
  const at = await cellAt(page, 0.5, 0.5);
  await (await showInPalette(page, 'Scatter muzzle')).tap();
  await page.touchscreen.tap(at.x, at.y);
  const count = await module(page, 'Scatter muzzle').count();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(module(page, 'Scatter muzzle')).toHaveCount(count);
  expect(await stored(page, 'saved')).toBeNull();
});

test('the test lab still has every suit for free', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gun-builder.mode', '"lab"'));
  await page.goto('/');
  await openSuit(page);
  await page.getByRole('button', { name: 'Late' }).tap();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(weight(page, '31 of 145')).toBeVisible();
  // A module can be placed in the room that adds.
  await expect(page.locator('.grid-floor')).toHaveAttribute('width', '400');
  expect((await cellAt(page, 9.5, 7.5)).x).toBeLessThan(375);
});
