# Bullethell builder

A top-down looter shooter for the browser where you engineer your own gun and shield
from looted modules. See the [game plan](docs/PLAN.md).

**Status:** steps 1 to 3 of the plan. You can build guns by mouse, touch or keyboard and
bench test them. There is no combat yet. The horde stress test is at `/stress.html`.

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
- `src/sim/combat/`: horde simulation, currently the stress test
- `src/ui/`: the gun builder
- `src/render/` and `src/stress/`: PixiJS view and the stress test page

`src/sim` must not use browser features. `npm run typecheck` enforces this.
