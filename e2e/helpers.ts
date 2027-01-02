import type { Locator, Page } from '@playwright/test';
import { Fingers } from './fingers.ts';

/** Tells the accelerator from the furnace accelerator. */
const startsWith = (name: string) => new RegExp(`^${name}`);

export const palette = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: startsWith(name) });

export const module = (page: Page, name: string): Locator =>
  page.getByRole('group', { name: /^(Gun|Shield) grid$/ }).getByRole('button', { name: startsWith(name) });

/** On an upright phone only one group of modules shows at a time, in a tab of its own, so this opens the right one. */
export async function showInPalette(page: Page, name: string): Promise<Locator> {
  const item = palette(page, name);
  const tab = page.getByRole('button', { name: 'Modules', exact: true });
  if (await tab.isVisible()) await tab.click();
  const groups = page.getByRole('group', { name: 'Kind of module' }).getByRole('button');
  for (const group of await groups.all()) {
    if (await item.isVisible()) break;
    await group.click();
  }
  return item;
}

/** Switches between building the gun and the shield. */
export const openGrid = (page: Page, kind: 'Gun' | 'Shield'): Promise<void> =>
  page.getByRole('group', { name: 'What to build' }).getByRole('button', { name: kind }).click();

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
  const floor = page.locator('.grid-floor');
  const box = (await floor.boundingBox())!;
  const size = box.width / (Number(await floor.getAttribute('width')) / 40);
  return { x: box.x + x * size, y: box.y + y * size };
}

/** Opens the firing range and waits for it to be running. */
export async function openRange(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Test fire' }).click();
  await page.locator('[data-testid=arena][data-player]').waitFor();
}

export async function playerAt(page: Page): Promise<{ x: number; y: number }> {
  const [x, y] = (await page.getByTestId('arena').getAttribute('data-player'))!.split(',').map(Number);
  return { x, y };
}

export async function rangeDps(page: Page): Promise<number> {
  return Number(await page.getByTestId('range-dps').textContent());
}

/** Opens the debugger and pauses it. */
export async function openDebugger(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Watch it run' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  return page.getByRole('region', { name: 'Debugger' });
}

export async function debugTime(page: Page): Promise<number> {
  return parseFloat((await page.getByTestId('time').textContent())!);
}

/** Presses and holds with a finger, long enough for any upgrade unless told otherwise. */
export async function hold(page: Page, button: Locator, ms = 1600): Promise<void> {
  // Waits until it can be reached, without pressing it.
  await button.tap({ trial: true });
  const box = (await button.boundingBox())!;
  const fingers = await Fingers.on(page);
  await fingers.down({ id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await page.waitForTimeout(ms);
  await fingers.up();
}

/** Taps away what fills the screen after a big upgrade. */
export async function enjoy(page: Page): Promise<void> {
  await page.getByTestId('moment').tap();
  await page.getByTestId('moment').waitFor({ state: 'detached' });
}

/** Serves the same build in the folder a preview gets too. */
export const servePreview = (page: Page): Promise<unknown> =>
  page.route('**/pr/30/**', async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace('/pr/30/', '/') }) }));
