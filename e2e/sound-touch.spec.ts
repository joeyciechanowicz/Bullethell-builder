import { expect, test, type Page } from '@playwright/test';
import { hold } from './helpers.ts';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 674 } });

interface Ears {
  ears: { opened: number; lengths: number[] };
}

/** Nobody listens to these tests, so this counts what the browser is asked to play. */
async function begin(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const ears = { opened: 0, lengths: [] as number[] };
    Object.assign(window, { ears });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...when) {
      ears.lengths.push(this.buffer!.duration);
      return start.apply(this, when);
    };
    const Original = AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        ears.opened++;
      }
    };
    localStorage.getItem('gun-builder.loot') ?? localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 500, cores: 0, modules: { generator: { grade: 0, spare: 9 } }, suit: {}, started: true }));
  });
  await page.goto('/');
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as Ears).ears.opened);
const played = (page: Page) => page.evaluate(() => (window as unknown as Ears).ears.lengths.length);

test('sound starts with a tap, and upgrades and fights are heard', async ({ page }) => {
  await begin(page);
  expect(await opened(page)).toBe(0);
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await expect.poll(() => opened(page)).toBe(1);
  // The very first tap may come too soon to be heard.
  await page.waitForTimeout(300);
  const before = await played(page);
  await hold(page, page.getByRole('button', { name: 'Upgrade Explosion generator' }), 900);
  await expect(page.getByTestId('scrap')).toHaveText('470');
  // Charging up, and the star.
  expect(await played(page)).toBeGreaterThanOrEqual(before + 2);
  await page.getByRole('button', { name: 'Close' }).tap();
  await page.getByRole('button', { name: 'Test fire' }).tap();
  const quiet = await played(page);
  await expect.poll(() => played(page), { timeout: 10_000 }).toBeGreaterThan(quiet + 5);
  expect(await opened(page)).toBe(1);
});

test('muting is one tap in any window, and is remembered', async ({ page }) => {
  // It goes on an expedition, which a slow machine takes a while to draw.
  test.setTimeout(90_000);
  await begin(page);
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  await page.getByRole('button', { name: 'Mute' }).tap();
  await expect(page.getByRole('button', { name: 'Unmute' })).toBeVisible();
  const before = await played(page);
  await hold(page, page.getByRole('button', { name: 'Upgrade Explosion generator' }), 900);
  await expect(page.getByTestId('scrap')).toHaveText('470');
  expect(await played(page)).toBe(before);

  await page.reload();
  await page.getByRole('button', { name: 'Explore' }).tap();
  await expect(page.getByRole('button', { name: 'Unmute' })).toBeVisible();
  expect(await opened(page)).toBe(0);
  await page.getByRole('button', { name: 'Set out' }).tap();
  await page.locator('[data-testid=arena][data-player]').waitFor();
  await page.getByRole('button', { name: 'Leave' }).tap();
  // Back on, without leaving the expedition.
  await page.getByRole('button', { name: 'Unmute' }).tap();
  await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();
  await expect.poll(() => opened(page)).toBe(1);
  await page.getByRole('button', { name: 'Keep going' }).tap();
  await expect.poll(() => played(page), { timeout: 10_000 }).toBeGreaterThan(0);
});
