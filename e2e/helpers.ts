import type { Locator, Page } from '@playwright/test';

export const palette = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name });

export const module = (page: Page, name: string): Locator =>
  page.getByRole('group', { name: 'Gun grid' }).getByRole('button', { name });

export async function load(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Builds' }).click();
  await page.getByRole('button', { name: `Load ${name}` }).click();
}

export async function openEmpty(page: Page): Promise<void> {
  await page.goto('/');
  await load(page, 'Empty grid');
}

export async function dps(page: Page): Promise<number> {
  return Number(await page.getByTestId('dps').textContent());
}

/** Screen position of a point on the grid, measured in cells. */
export async function cellAt(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = (await page.locator('.grid-floor').boundingBox())!;
  return { x: box.x + (x / 8) * box.width, y: box.y + (y / 6) * box.height };
}
