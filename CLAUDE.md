# Working on this game

- **Optimise for mobile first.** The main device is a phone held upright, used with one thumb.
  Design every screen for 375 x 674 usable pixels, then check larger ones. The rules are in
  [docs/PLAN.md](docs/PLAN.md#mobile-first).
- Screen space is scarce. Give new features a tab or existing space, not a new permanent row.
- Phones reserve edges of the screen, so share out what is left inside the safe-area insets.
  Never size from the screen height.
- Extend `everything fits on a small phone` in `e2e/touch.spec.ts` when a screen changes.
- Say it with a number, an icon or a picture first, and words last. No help paragraphs, advice,
  jokes or scene setting. The rules are in [docs/PLAN.md](docs/PLAN.md#words).
- `src/sim` is pure logic: no browser features, fixed steps, seeded randomness.
- The gun and suit (`shield` in the code) share one pipeline in `src/sim/pipeline`. Don't fork it.
- `npm run check` runs everything the automated checks do.
