# Bullethell builder

A top-down looter shooter for the browser where you engineer your own gun and suit
from looted modules. See the [game plan](docs/PLAN.md).

**Play it** at <https://joeyciechanowicz.github.io/Bullethell-builder/>. Every merge to `main` is published there
once its checks pass. Progress is saved in your browser, so each device has its own.

**Every open pull request gets a preview** in `pr/<number>/` of the same site, linked from a comment on it. It asks
whether to play with a temporary save or your main one. Only branches of this repository get one.

**The game is optimised for mobile first**: a phone held upright, played with one thumb. See
[what that means](docs/PLAN.md#mobile-first) before changing any screen.

**Status:** steps 1 to 30 of the plan. You can build a gun and a suit by mouse, touch or keyboard,
bench test them, shoot at dummies in the firing range, and replay the gun in the debugger to see why
it jams or overheats. You can take both into a fight against a horde you choose, or on an expedition
from the star map to bring home loot, with crates that strengthen a module you wear for that run or hold a part to take home, and a boss at the end.
Beating a level opens the next. You build with the modules you have found, as many of each as fit,
and duplicates raise their level. On reaching rare and epic a module learns something new, which makes guns work that didn't before, and you can hunt for the one you want. Bosses leave legendary modules, one of a kind each, and cores
upgrade those one choice at a time. The last boss of each cluster takes better gear than the levels before it. The test lab has everything unlocked. Scrap and cores also buy a
better suit and bigger grids. A beaten cluster can be made harder without end. The stress test is at `/stress.html`.

## Commands

Needs Node 22 or later.

| Command | What it does |
|---|---|
| `npm install` | Installs everything |
| `npm run dev` | Runs the page locally, and on your network for testing on a phone |
| `npm test` | Runs the simulation tests |
| `npm run test:browser` | Builds, then tests the builder in a real browser with mouse and touch |
| `npm run balance` | Searches for the strongest builds, to find modules that are too strong or never worth using |
| `npm run pacing` | Plays the whole game from an empty save, to see how long each level takes and when players get stuck |
| `npm run check` | Everything the automated checks do |

## Where things are

- `src/sim/pipeline/`: how packets, heat and power move through a grid of modules
- `src/sim/content/`: module definitions and all tuning numbers
- `src/sim/collection.ts`: what you own, and upgrading it
- `src/sim/combat/`: projectiles, the shield, the firing range, the horde fight, expeditions and the stress test
- `src/story.ts`: every name and line of the story. Change it freely, as nothing else depends on it
- `src/storage/`: saves. `saves.ts` knows what is saved, and `store.ts` is all it asks of the place that keeps it, for now the browser's local storage
- `src/app/`: the game clock, and controls for keyboard, mouse and touch
- `src/ui/`: the gun and suit builder, debugger, range, horde and expedition screens
- `src/render/`: PixiJS views
- `src/stress/`: the stress test page

`src/sim` must not use browser features. `npm run typecheck` enforces this.
