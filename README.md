# Bullethell builder

A top-down looter shooter for the browser where you engineer your own gun and shield
from looted modules. See the [game plan](docs/PLAN.md).

**Status:** steps 1 to 6 of the plan. You can build guns by mouse, touch or keyboard, bench
test them, shoot them at dummies in the firing range, and replay them in the debugger to see
why they jam or overheat. You can also take them into a fight against a horde you choose. There
are no shields or expeditions yet. The stress test is at `/stress.html`.

## Commands

Needs Node 22 or later.

| Command | What it does |
|---|---|
| `npm install` | Installs everything |
| `npm run dev` | Runs the page locally, and on your network for testing on a phone |
| `npm test` | Runs the simulation tests |
| `npm run test:browser` | Builds, then tests the builder in a real browser with mouse and touch |
| `npm run check` | Everything the automated checks do |

## Where things are

- `src/sim/pipeline/`: how packets, heat and power move through a grid of modules
- `src/sim/content/`: module definitions and all tuning numbers
- `src/sim/combat/`: projectiles, the firing range, the horde fight and the stress test
- `src/app/`: the game clock, and controls for keyboard, mouse and touch
- `src/ui/`: the gun builder, debugger, range and horde screens
- `src/render/`: PixiJS views
- `src/stress/`: the stress test page

`src/sim` must not use browser features. `npm run typecheck` enforces this.
