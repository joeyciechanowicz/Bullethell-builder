import { expect, type Page, test } from '@playwright/test';
import { servePreview } from './helpers.ts';

const names = (page: Page) => page.evaluate(() => Object.keys(localStorage).sort());
const button = (page: Page, name: RegExp) => page.getByRole('button', { name });

test.beforeEach(({ page }) => servePreview(page));

test('a preview plays with a temporary save, and leaves the real one alone', async ({ page }) => {
  await page.goto('/pr/30/');
  // The real save, which is in the lab here, would open the lab.
  await button(page, /^New temporary save/).tap();
  await expect(button(page, /^Explore/)).toBeVisible();
  await button(page, /^Builds/).tap();
  await page.getByRole('textbox', { name: 'Name for this gun' }).fill('Mine');
  await page.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Load Mine', exact: true })).toBeVisible();
  const kept = await names(page);
  expect(kept).toContain('gun-builder-pr-30.saved');
  expect(kept.filter((name) => name.startsWith('gun-builder.'))).toEqual(['gun-builder.mode']);

  await page.reload();
  await button(page, /^Temporary save/).tap();
  await button(page, /^Builds/).tap();
  await expect(page.getByRole('button', { name: 'Load Mine', exact: true })).toBeVisible();

  await page.reload();
  await button(page, /^New temporary save/).tap();
  await button(page, /^Builds/).tap();
  await expect(page.getByRole('heading', { name: 'Your guns' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load Mine', exact: true })).toHaveCount(0);
});

test('a preview can play with the real save', async ({ page }) => {
  await page.goto('/pr/30/');
  await button(page, /^Main save/).tap();
  await button(page, /^Builds/).tap();
  await expect(page.getByRole('button', { name: 'Test lab' })).toHaveAttribute('aria-pressed', 'true');
  expect((await names(page)).filter((name) => name.startsWith('gun-builder-pr-'))).toEqual([]);
});

test('the real game starts at once', async ({ page }) => {
  await page.goto('/');
  await expect(button(page, /^Builds/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Preview/ })).toHaveCount(0);
});
