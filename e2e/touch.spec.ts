import { expect, test, type Page } from '@playwright/test';
import { LEVEL_IDS, LOOT_MODULES } from '../src/sim/content/levels.ts';
import { LEGENDARIES, MODULES } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { encodeBuild } from '../src/storage/build-code.ts';
import { Fingers } from './fingers.ts';
import { cellAt, dps, load, module, openEmpty, palette, openGrid, servePreview, showInPalette } from './helpers.ts';

/** Modules appear above the finger holding them; this undoes touchLift in Builder.tsx. */
function fingerFor(y: number, screenHeight: number): number {
  return Math.min(y + 56, (2 * y + screenHeight) / 3);
}

async function middle(page: Page, name: string): Promise<{ x: number; y: number }> {
  await (await showInPalette(page, name)).scrollIntoViewIfNeeded();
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
      await fingers.lift(second);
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
  await dragIn(page, fingers, 'Accelerator', 5, 2);
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(module(page, 'Accelerator')).toHaveCount(0);
  await expect(module(page, 'Explosion generator')).toHaveCount(1);
});

test('everything you press is at least 44 pixels tall', async ({ page }) => {
  await page.goto('/');
  const small = await page.locator('button:not(.link)').evaluateAll((buttons) =>
    buttons.filter((b) => b.checkVisibility() && b.getBoundingClientRect().height < 44).map((b) => b.textContent),
  );
  expect(small).toEqual([]);
  const floor = (await page.locator('.grid-floor').boundingBox())!;
  expect(floor.width / 6).toBeGreaterThanOrEqual(40);
});

/** Screen edges a phone keeps for itself: its own bars, and those of the app showing the page. */
interface Edges {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const NO_EDGES: Edges = { top: 0, bottom: 0, left: 0, right: 0 };

async function reserveEdges(page: Page, insets: Edges): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
}

/** Which of these are cut off by the usable screen, or by the panel they scroll in. */
const cutOff = (page: Page, selector: string, edges: Edges) =>
  page.locator(selector).evaluateAll((elements, edges) =>
    elements
      .filter((e) => {
        if (!e.checkVisibility()) return false;
        const text = document.createRange();
        text.selectNodeContents(e);
        // Shapes and bars hold nothing, so they are measured themselves.
        const inner = (e.hasChildNodes() ? text : e).getBoundingClientRect();
        const panel = e.closest('aside, .palette')?.getBoundingClientRect();
        const outer = e.matches('button') ? e.getBoundingClientRect() : (panel ?? inner);
        return (
          inner.left < outer.left ||
          inner.right > outer.right ||
          inner.left < edges.left ||
          inner.right > innerWidth - edges.right ||
          inner.top < edges.top ||
          inner.bottom > Math.min(innerHeight - edges.bottom, panel?.bottom ?? Infinity)
        );
      })
      .map((e) => e.textContent),
    edges,
  );

/** Opens each group of modules in turn, checking that all of it can be seen. */
async function everyGroupFits(page: Page, edges: Edges): Promise<void> {
  const groups = await page.getByRole('group', { name: 'Kind of module' }).getByRole('button').all();
  expect(groups.length).toBeGreaterThan(2);
  for (const group of groups) {
    await group.tap();
    await expect(group).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('.palette-item:visible').count()).toBeGreaterThan(0);
    expect(await cutOff(page, '.groups button, .is-open .palette-item', edges)).toEqual([]);
    expect(await page.locator('.palette').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
  }
}

for (const [name, { edges = NO_EDGES, ...size }] of Object.entries<{ width: number; height: number; edges?: Edges }>({
  // Measured from a screenshot of the Claude app on an iPhone.
  'upright in the Claude app': { width: 375, height: 812, edges: { top: 104, bottom: 34, left: 0, right: 0 } },
  'sideways around a notch': { width: 812, height: 375, edges: { top: 0, bottom: 21, left: 50, right: 50 } },
  upright: { width: 375, height: 708 },
  'upright with browser bars': { width: 375, height: 640 },
  'upright and narrow': { width: 360, height: 640 },
  sideways: { width: 667, height: 330 },
})) {
  test(`everything fits on a small phone held ${name}`, async ({ page }) => {
    // It goes through nearly every screen, which takes a slow machine a while.
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await reserveEdges(page, edges);
    // A preview asks which save to use. It asks the most when there is a temporary one already.
    await servePreview(page);
    await page.goto('/pr/30/');
    await page.evaluate(() => localStorage.setItem('gun-builder-pr-30.mode', '"gear"'));
    await page.reload();
    await expect(page.locator('.preview-start button')).toHaveCount(3);
    expect(await cutOff(page, '.preview-start button', edges)).toEqual([]);

    await page.goto('/');
    const upright = size.height > size.width;
    const gridHeight = async () => (await page.locator('.grid-floor').boundingBox())!.height;
    const before = await gridHeight();
    for (const label of [/^Weight/, /^Power/]) {
      expect((await page.getByRole('group', { name: label }).boundingBox())!.width).toBeGreaterThan(90);
    }
    // Held sideways, the tools are icons with no visible label.
    expect(await cutOff(page, upright ? '.top button, .top .meter, .tools button, .tabs button' : '.top button, .top .meter, .tabs button', edges)).toEqual([]);
    if (upright) await everyGroupFits(page, edges);

    // Whatever a module has to say when you pick it.
    await (await showInPalette(page, 'Bullet feeder')).tap();
    const texts = Object.values(MODULES).map((m) => m.description);
    const hint = page.getByRole('status');
    await expect(hint).toContainText(MODULES.feeder.description);
    const long = await hint.evaluate((e, texts) => {
      const was = [...e.childNodes];
      const over = texts.filter((text) => (e.replaceChildren(text), e.scrollHeight > e.clientHeight + 1));
      e.replaceChildren(...was);
      return over;
    }, texts);
    expect(long).toEqual([]);
    expect(await gridHeight()).toBeCloseTo(before, 0);
    await palette(page, 'Bullet feeder').tap();

    await page.locator('.tabs button').last().tap();
    await expect(page.getByTestId('dps')).toHaveText('122');
    expect(await cutOff(page, '.bench-main, .bench dt, .bench dd, .bench-actions button', edges)).toEqual([]);

    await module(page, 'Explosion generator').tap();
    await page.getByRole('button', { name: 'Details' }).tap();
    const details = page.getByRole('region', { name: 'Selected module' });
    await expect(details).toContainText('+20 charge');
    expect(await cutOff(page, '.inspector p', edges)).toEqual([]);

    // Loading into the same grid size, so only the message could change the layout.
    await page.getByRole('button', { name: 'Builds' }).tap();
    await page.getByRole('button', { name: 'Load Twin charge' }).tap();
    await expect(page.getByRole('status')).toContainText('Loaded Twin charge');
    expect(await gridHeight()).toBeCloseTo(before, 0);

    // The one that takes the most explaining.
    await load(page, 'Phase echo');
    await module(page, 'Echo chamber').tap();
    await page.getByRole('button', { name: 'Details' }).tap();
    await expect(details).toContainText('Legendary');
    expect(await cutOff(page, '.inspector p', edges)).toEqual([]);

    // The shield gets the very same space.
    await openGrid(page, 'Shield');
    await load(page, 'Mirror shield');
    if (upright) await everyGroupFits(page, edges);
    await page.locator('.tabs button').last().tap();
    // The last one has the most to say.
    for (const shield of ['Mirror shield', 'Siphon shield', 'Shockwave shield']) {
      await load(page, shield);
      await expect(page.getByTestId('blocked')).toHaveText(/[1-9]\d%/);
      expect(await cutOff(page, '.bench-main, .bench dt, .bench dd, .bench-actions button', edges)).toEqual([]);
      expect(await cutOff(page, '.top button, .tabs button', edges)).toEqual([]);
    }
    await expect(page.getByRole('region', { name: 'Shield test' })).toContainText(/Pulses[1-9]\d*\/min/);

    await page.getByRole('button', { name: 'Fight a horde' }).tap();
    const dialog = page.getByRole('dialog', { name: 'Fight a horde' });
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(edges.top);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height - edges.bottom);
    await dialog.getByRole('button', { name: 'Close' }).tap();

    await page.getByRole('button', { name: 'Practice' }).tap();
    await page.getByRole('button', { name: 'Next cluster' }).tap();
    await expect(page.getByRole('heading', { name: 'Furnaces' })).toBeVisible();
    await page.getByRole('button', { name: 'Next cluster' }).tap();
    await expect(page.getByRole('heading', { name: 'Ironworks' })).toBeVisible();
    await page.getByRole('button', { name: 'Next cluster' }).tap();
    await expect(page.getByRole('heading', { name: 'Deep' })).toBeVisible();
    // The one with the most to dodge, each with what it does to you.
    await page.getByRole('group', { name: 'Deep' }).getByRole('button', { name: 'Frozen Sea' }).tap();
    await expect(page.locator('.boss-chips').getByRole('img', { name: 'Frozen' })).toBeVisible();
    if (upright) expect(await cutOff(page, '.boss-chips > span', edges)).toEqual([]);
    // The one with the most to say.
    await page.getByRole('group', { name: 'Deep' }).getByRole('button', { name: 'Heart' }).tap();
    await page.getByRole('button', { name: 'Boss only' }).tap();
    await page.locator('dialog').evaluate((dialog) => dialog.scrollTo(0, 0));
    await expect(page.locator('.boss-chips')).toContainText('Heart');
    await expect(page.getByRole('img', { name: '90 s until it overloads' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Deep' }).getByRole('button', { name: 'Heart' })).toBeInViewport({ ratio: 1 });
    expect(await cutOff(page, 'dialog h2, .cluster-name *, .dialog-action button', edges)).toEqual([]);
    await page.getByRole('button', { name: 'Set out' }).tap();
    await page.locator('[data-testid=arena][data-player]').waitFor();
    expect(await cutOff(page, '.range-top button, .level-badge, .danger, .haul, .gauge, .gauge .bar, .thumb, .legend, .legend span', edges)).toEqual([]);

    await page.keyboard.down('KeyW');
    await expect(page.getByTestId('boss')).toHaveText('Heart', { timeout: 30_000 });
    await page.keyboard.up('KeyW');
    await expect(page.getByRole('meter', { name: 'Heart' })).toBeVisible();
    await expect(page.getByTestId('overload')).toHaveText(/^\d+ s$/);
    expect(await cutOff(page, '.range-top button, .range-top strong, .overload, .boss-health, .haul, .gauge, .gauge .bar', edges)).toEqual([]);
    // Both at once, as the fight goes on meanwhile.
    const room = await page.evaluate(() => {
      const [clock, haul] = ['.overload', '.haul'].map((part) => document.querySelector(part)!.getBoundingClientRect());
      return haul.left - clock.right;
    });
    expect(room).toBeGreaterThanOrEqual(0);
  });
}

test('a small phone says when a mix lacks what it needs, and where', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 674 });
  await page.goto('/');
  // The arc coil and what makes the lightning useful, the wrong way around.
  const coil = STARTERS.find((s) => s.name === 'Plasma coil')!.build;
  const swapped = { ...coil, placements: coil.placements.map((p) => (p.module === 'arc-coil' ? { ...p, module: 'plasma' } : p.module === 'plasma' ? { ...p, module: 'arc-coil' } : p)) };
  await page.getByRole('button', { name: 'Builds' }).tap();
  await page.getByRole('textbox', { name: 'Paste a gun code' }).fill(encodeBuild(swapped));
  await page.getByRole('textbox', { name: 'Paste a gun code' }).press('Enter');
  await page.locator('.tabs button').last().tap();
  const problem = page.getByRole('list', { name: 'Problems' }).getByRole('listitem');
  await expect(problem).toHaveText('Plasma: needs fire + lightning first');
  expect(await cutOff(page, '.bench-main, .warnings li, .tabs button', NO_EDGES)).toEqual([]);
});

test('a full collection still fits an upright phone, numbers and all', async ({ page }) => {
  const edges = { top: 104, bottom: 34, left: 0, right: 0 };
  await page.setViewportSize({ width: 375, height: 812 });
  await reserveEdges(page, edges);
  // One upgrade short of the best, with the most to say.
  const modules = Object.fromEntries(LOOT_MODULES.map((id) => [id, { grade: 13, spare: id === 'generator' ? 768 : 0 }]));
  await page.addInitScript(({ modules, legendaries, beaten }) => {
    localStorage.setItem('gun-builder.mode', '"gear"');
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 9999, cores: 99, modules, legendaries, beaten, started: true }));
  }, { modules, legendaries: LEGENDARIES.slice(0, 1), beaten: Object.fromEntries(LEVEL_IDS.map((id) => [id, 88])) });
  await page.goto('/');
  expect(await cutOff(page, '.top button, .top .ready-dot, .top .meter', edges)).toEqual([]);
  await everyGroupFits(page, edges);

  await module(page, 'Explosion generator').tap();
  await page.getByRole('button', { name: 'Details' }).tap();
  expect(await cutOff(page, '.inspector p, .inspector button', edges)).toEqual([]);
  await page.getByRole('button', { name: 'Upgrade', exact: true }).tap();
  const tooWide = () =>
    page.locator('dialog').evaluate((dialog) => {
      const { right } = dialog.getBoundingClientRect();
      return [...dialog.querySelectorAll('*')].filter((e) => {
        const box = (e.closest('li, button') ?? dialog).getBoundingClientRect();
        return e.getBoundingClientRect().right > Math.min(right, box.right) + 0.5;
      }).map((e) => e.textContent);
    });
  await expect(page.getByRole('button', { name: 'Upgrade Explosion generator' })).toBeEnabled();
  expect(await tooWide()).toEqual([]);
  expect(await cutOff(page, 'dialog header button, dialog .places button, .places .ready-dot, [aria-label="Upgrade Explosion generator"], .workshop-list li:first-child small', edges)).toEqual([]);
  // Names take two lines at most, and what is missing, what it learns next and what a star would do take one each.
  const heights = await page.locator('.workshop-list li').evaluateAll((all) => all.map((e) => e.clientHeight));
  expect(Math.max(...heights)).toBeLessThan(135);
  await page.getByRole('button', { name: 'Close' }).tap();

  await openGrid(page, 'Shield');
  await everyGroupFits(page, edges);
  await page.getByRole('button', { name: 'Explore' }).tap();
  const map = page.getByRole('dialog', { name: 'Star map' });
  // Everything about every level is in view at once.
  for (const cluster of ['Rim', 'Furnaces', 'Ironworks', 'Deep']) {
    if (cluster !== 'Rim') await map.getByRole('button', { name: 'Next cluster' }).tap();
    else while (await map.getByRole('button', { name: 'Previous cluster' }).isEnabled()) await map.getByRole('button', { name: 'Previous cluster' }).tap();
    const nodes = map.getByRole('group', { name: cluster }).getByRole('button');
    await expect(nodes.first()).toBeInViewport({ ratio: 1 });
    for (const node of await nodes.all()) {
      await node.tap();
      await expect(node).toHaveAttribute('aria-pressed', 'true');
      // Its emblem sits inside its circle.
      const [circle, emblem] = await Promise.all([node.locator('i').boundingBox(), node.locator('.level-emblem').boundingBox()]);
      expect(emblem!.x).toBeGreaterThan(circle!.x);
      expect(emblem!.width).toBeLessThan(circle!.width * 0.7);
      expect(await cutOff(page, `dialog h2, dialog header button, .cluster-name *, .threat *, .node[aria-pressed=true] *:not(path), .level-facts p, .level-facts p > *, .level-facts li, .level-facts li > span, .level-facts li > b, .dialog-action button`, edges)).toEqual([]);
    }
  }
});

test('a legendary can only be placed once', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 674 });
  await openEmpty(page);
  await (await showInPalette(page, 'Phase link')).tap();
  const link = module(page, 'Phase link');
  for (const [x, count] of [[1.5, 1], [3.5, 2], [5.5, 2]] as const) {
    const at = await cellAt(page, x, 1.5);
    await page.touchscreen.tap(at.x, at.y);
    await expect(link).toHaveCount(count);
  }
  // Tapping it again points out the one you have.
  await page.touchscreen.tap(...Object.values(await cellAt(page, 5.5, 3.5)) as [number, number]);
  await expect(page.getByRole('button', { name: 'Rotate' })).toBeDisabled();
  await palette(page, 'Phase link').tap();
  await expect(page.getByRole('status')).toHaveText('Already placed');
  await expect(link.first()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Remove' }).tap();
  await expect(link).toHaveCount(1);
});

test('what you wear only lists legendaries you have found', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gun-builder.mode', '"gear"');
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 0, cores: 0, modules: {}, legendaries: ['sunheart', 'nonsense'], started: false }));
  });
  await page.goto('/');
  await (await showInPalette(page, 'Sunheart')).tap();
  await expect(palette(page, 'Echo chamber')).toHaveCount(0);
  await openGrid(page, 'Shield');
  await expect(page.getByRole('group', { name: 'Kind of module' }).getByRole('button', { name: 'Legendary' })).toHaveCount(0);
});

test('buying a suit fits an upright phone', async ({ page }) => {
  const edges = { top: 104, bottom: 34, left: 0, right: 0 };
  await page.setViewportSize({ width: 375, height: 812 });
  await reserveEdges(page, edges);
  // The longest numbers there are.
  await page.addInitScript(() => {
    localStorage.setItem('gun-builder.mode', '"gear"');
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 99999, cores: 7, modules: {}, suit: { weight: 9, power: 6, battery: 5, gun: 2, shield: 2 } }));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /^Suit/ }).tap();
  await expect(dialog.getByRole('listitem')).toHaveCount(5);
  await expect(dialog.getByRole('button', { name: 'Upgrade Gun grid' })).toBeDisabled();
  expect(await cutOff(page, 'dialog header button, .places button, .suit-list li *', edges)).toEqual([]);
  const tops = await dialog.getByRole('listitem').evaluateAll((all) => all.map((e) => e.clientHeight));
  expect(Math.max(...tops)).toBeLessThan(80);
});

test('the workshop and breakthrough guns fit a small phone', async ({ page }) => {
  const edges = { top: 104, bottom: 34, left: 0, right: 0 };
  await page.setViewportSize({ width: 375, height: 812 });
  await reserveEdges(page, edges);
  await page.addInitScript((ids) => {
    localStorage.setItem('gun-builder.mode', '"gear"');
    // Everything one step from its next breakthrough, so there is as much to say as there can be.
    const modules = Object.fromEntries(ids.map((id, i) => [id, { grade: i % 2 ? 4 : 9, spare: 500 }]));
    localStorage.setItem('gun-builder.loot', JSON.stringify({ started: true, scrap: 99_999, cores: 0, modules }));
  }, LOOT_MODULES);
  await page.goto('/');
  // The button to upgrade it needs no scrolling, whatever the module has learned.
  await module(page, 'Explosion generator').tap();
  await page.getByRole('button', { name: 'Details' }).tap();
  const details = page.getByRole('region', { name: 'Selected module' });
  await expect(details).toContainText('Safety valve');
  expect(await cutOff(page, '.inspector header *, .inspector .learns', edges)).toEqual([]);

  await details.getByRole('button', { name: 'Upgrade' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Upgrades' });
  const sideways = () => dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);
  const tile = dialog.getByRole('listitem').first();
  await tile.getByRole('button', { name: /^Explosion generator/ }).tap();
  await expect(tile.locator('.gains')).toContainText('→');
  expect(await cutOff(page, 'dialog header button, .places button, .workshop-list li:first-child :is(p, small, button)', edges)).toEqual([]);
  // All there is to know about one module at once, hunting for it included.
  await expect(tile.getByRole('button', { name: /^Hunt/ })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Close' }).tap();

  await page.getByRole('button', { name: 'Builds' }).tap();
  const builds = page.getByRole('dialog', { name: 'Builds' });
  await expect(builds).toContainText('Breakthrough guns');
  expect(await builds.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
});

test('upgrading legendaries fits an upright phone', async ({ page }) => {
  const edges = { top: 104, bottom: 34, left: 0, right: 0 };
  await page.setViewportSize({ width: 375, height: 812 });
  await reserveEdges(page, edges);
  await page.addInitScript((legendaries) => {
    const traits = Object.fromEntries(legendaries.map((id) => [id, ['power', 'cooling', 'thrift', 'lightness']]));
    localStorage.setItem('gun-builder.mode', '"gear"');
    localStorage.setItem('gun-builder.loot', JSON.stringify({ scrap: 9999, cores: 19, modules: {}, legendaries, traits }));
  }, LEGENDARIES);
  await page.goto('/');
  await everyGroupFits(page, edges);
  await page.getByRole('button', { name: 'Upgrades' }).tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Legendary' }).tap();
  const parts = 'dialog header button, .places button, .shaper-list button, .shaper-top *, .shaper-choices > *, .shaper-choices small, .dialog-action button';
  for (const which of await page.getByRole('group', { name: 'Which legendary' }).getByRole('button').all()) {
    await which.tap();
    // Even the priciest one, and one you are a core short of.
    await dialog.getByRole('button', { name: /^Speed/ }).tap();
    await expect(dialog.getByRole('button', { name: /Kavenolizi/ })).toBeDisabled();
    expect(await cutOff(page, parts, edges)).toEqual([]);
    // Every choice and the button below them, with no scrolling.
    const button = (await dialog.locator('.dialog-action').boundingBox())!;
    const last = (await dialog.locator('.shaper-choices > *').last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(button.y);
  }
});

test('modules can be picked up, and removed, from an upright phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 708 });
  await openEmpty(page);
  await dragIn(page, await Fingers.on(page), 'Gate', 2.5, 2.5);
  const gate = module(page, 'Gate');
  await expect(gate).toHaveCount(1);

  // The list comes back as the place to drop it, whichever tab is open.
  await page.locator('.tabs button').last().tap();
  const fingers = await Fingers.on(page);
  const at = await cellAt(page, 2.5, 2.5);
  await fingers.down({ id: 1, ...at });
  await fingers.move({ id: 1, x: at.x, y: at.y + 60 });
  await expect(page.locator('.palette-remove')).toBeVisible();
  await fingers.move({ id: 1, x: 180, y: 640 });
  await fingers.up();
  await expect(gate).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Bench test' })).toBeVisible();
});

test('a module is selected once placed, so Rotate turns it straight away', async ({ page }) => {
  await openEmpty(page);
  const radiators = module(page, 'Radiator');
  const rotate = page.getByRole('button', { name: 'Rotate' });
  const lying = async (i: number) => {
    const { width, height } = (await radiators.nth(i).boundingBox())!;
    return width > height;
  };

  // Tapped into place. The next copy matches the one just turned.
  await palette(page, 'Radiator').tap();
  const first = await cellAt(page, 1.5, 1);
  await page.touchscreen.tap(first.x, first.y);
  await expect(radiators).toHaveAttribute('aria-pressed', 'true');
  await rotate.tap();
  await expect.poll(() => lying(0)).toBe(true);
  const second = await cellAt(page, 2, 4.5);
  await page.touchscreen.tap(second.x, second.y);
  await expect(radiators).toHaveCount(2);
  expect(await lying(1)).toBe(true);

  // Dragged into place.
  await dragIn(page, await Fingers.on(page), 'Accelerator', 4.5, 3);
  const accelerator = module(page, 'Accelerator');
  await expect(accelerator).toHaveAttribute('aria-pressed', 'true');
  await rotate.tap();
  const shape = async () => {
    const { width, height } = (await accelerator.boundingBox())!;
    return width > height ? 'lying' : 'upright';
  };
  await expect.poll(shape).toBe('lying');

  // A double tap turns it once more.
  await accelerator.tap();
  await accelerator.tap();
  await expect.poll(shape).toBe('upright');
});
