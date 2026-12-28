import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { cellAt, dps, module, openEmpty, palette } from './helpers.ts';

/** Modules appear above the finger holding them; this undoes touchLift in Builder.tsx. */
function fingerFor(y: number, screenHeight: number): number {
  return Math.min(y + 56, (2 * y + screenHeight) / 3);
}

interface Finger {
  id: number;
  x: number;
  y: number;
}

/** Real touch input, which the browser also uses for scrolling and cancelling. */
class Fingers {
  private readonly cdp: CDPSession;
  private constructor(cdp: CDPSession) {
    this.cdp = cdp;
  }
  static async on(page: Page): Promise<Fingers> {
    return new Fingers(await page.context().newCDPSession(page));
  }
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]) {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  down = (...f: Finger[]) => this.send('touchStart', f);
  move = (...f: Finger[]) => this.send('touchMove', f);
  /** Lifts every finger not listed. An end event always lifts them all, so a move is used for some. */
  up = (...staying: Finger[]) => this.send(staying.length > 0 ? 'touchMove' : 'touchEnd', staying);

  async glide(id: number, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
    for (let i = 1; i <= steps; i++) {
      await this.move({ id, x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    }
  }
}

async function middle(page: Page, name: string): Promise<{ x: number; y: number }> {
  await palette(page, name).scrollIntoViewIfNeeded();
  const box = (await palette(page, name).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags from the list with one finger, tapping Rotate with a second one on the way. */
async function dragIn(page: Page, fingers: Fingers, name: string, x: number, y: number, turns = 0): Promise<void> {
  const from = await middle(page, name);
  const cell = await cellAt(page, x, y);
  const to = { x: cell.x, y: fingerFor(cell.y, page.viewportSize()!.height) };
  await fingers.down({ id: 1, ...from });
  // Set off sideways, as the list itself scrolls up and down.
  const out = { x: to.x, y: from.y };
  await fingers.glide(1, from, out);
  if (turns > 0) {
    const button = (await page.getByRole('button', { name: 'Rotate' }).boundingBox())!;
    const second = { id: 2, x: button.x + button.width / 2, y: button.y + button.height / 2 };
    for (let i = 0; i < turns; i++) {
      await fingers.down({ id: 1, ...out }, second);
      await fingers.up({ id: 1, ...out });
    }
  }
  await fingers.glide(1, out, to);
  await fingers.up();
}

test('builds a working gun from an empty grid by touch', async ({ page }) => {
  await openEmpty(page);
  const fingers = await Fingers.on(page);
  await dragIn(page, fingers, 'Bullet feeder', 1, 5.5, 1);
  await dragIn(page, fingers, 'Left-turn conduit', 2.5, 5.5, 1);
  await dragIn(page, fingers, 'Explosion generator', 3, 4);
  await dragIn(page, fingers, 'Accelerator', 2.5, 2);
  await dragIn(page, fingers, 'Scatter muzzle', 2.5, 0.5);
  await expect(page.getByRole('list', { name: 'Problems' })).toHaveCount(0);
  await expect.poll(() => dps(page)).toBeGreaterThan(50);
});

test('places by tapping the list, Rotate, then the grid', async ({ page }) => {
  await openEmpty(page);
  await palette(page, 'Bullet feeder').tap();
  await page.getByRole('button', { name: 'Rotate' }).tap();
  const at = await cellAt(page, 1, 5.5);
  await page.touchscreen.tap(at.x, at.y);
  await expect(module(page, 'Bullet feeder')).toHaveAccessibleName(/column 1, row 6/);
});

test('a second finger turns the module the first is holding', async ({ page }) => {
  await openEmpty(page);
  await dragIn(page, await Fingers.on(page), 'Accelerator', 4, 2.5, 1);
  const box = (await module(page, 'Accelerator').boundingBox())!;
  expect(box.width).toBeGreaterThan(box.height * 1.5);
  await expect(module(page, 'Accelerator')).toHaveAccessibleName(/column 4, row 3/);
});

test('swiping up scrolls the module list instead of picking one up', async ({ page }) => {
  await openEmpty(page);
  const fingers = await Fingers.on(page);
  const from = await middle(page, 'Explosion generator');
  await fingers.down({ id: 1, ...from });
  await fingers.glide(1, from, { x: from.x, y: from.y - 120 }, 12);
  await fingers.up();
  await expect.poll(() => page.locator('.palette').evaluate((e) => e.scrollTop)).toBeGreaterThan(40);
  await expect(palette(page, 'Explosion generator')).toHaveAttribute('aria-pressed', 'false');
  await expect(module(page, 'Explosion generator')).toHaveCount(0);
});

test('pinching zooms the grid, and one finger then pans it', async ({ page }) => {
  await page.goto('/');
  const fingers = await Fingers.on(page);
  const a = await cellAt(page, 5.5, 2);
  const b = await cellAt(page, 7.5, 2);
  const box = async () => (await module(page, 'Explosion generator').boundingBox())!;
  const before = await box();
  await fingers.down({ id: 1, ...a });
  await fingers.down({ id: 1, ...a }, { id: 2, ...b });
  for (let i = 1; i <= 6; i++) {
    await fingers.move({ id: 1, x: a.x - i * 12, y: a.y }, { id: 2, x: b.x + i * 6, y: b.y });
  }
  await fingers.up();
  await expect.poll(async () => (await box()).width).toBeGreaterThan(before.width * 1.5);

  const zoomed = await box();
  const free = { x: b.x, y: b.y };
  await fingers.down({ id: 3, ...free });
  await fingers.glide(3, free, { x: free.x + 60, y: free.y });
  await fingers.up();
  await expect.poll(async () => (await box()).x).toBeGreaterThan(zoomed.x + 30);
  await page.getByRole('button', { name: 'Fit' }).tap();
  await expect.poll(async () => (await box()).width).toBeCloseTo(before.width, 0);
});

test('undo straight after a drag is not lost, and counts once', async ({ page }) => {
  await openEmpty(page);
  const fingers = await Fingers.on(page);
  await dragIn(page, fingers, 'Explosion generator', 3, 4);
  await dragIn(page, fingers, 'Accelerator', 6, 2);
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(module(page, 'Accelerator')).toHaveCount(0);
  await expect(module(page, 'Explosion generator')).toHaveCount(1);
});

test('everything you press is at least 44 pixels tall', async ({ page }) => {
  await page.goto('/');
  const small = await page.locator('button:not(.link)').evaluateAll((buttons) =>
    buttons.filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent),
  );
  expect(small).toEqual([]);
  const floor = (await page.locator('.grid-floor').boundingBox())!;
  expect(floor.width / 8).toBeGreaterThanOrEqual(40);
});
