# Bullethell builder

A top-down looter shooter for the browser where you engineer your own gun and shield
from looted modules. See the [game plan](docs/PLAN.md).

**Status:** steps 1 and 2 of the plan. The gun pipeline runs and is tested, but has no
interface yet. The page shows the horde stress test.

## Commands

Needs Node 22 or later.

| Command | What it does |
|---|---|
| `npm install` | Installs everything |
| `npm run dev` | Runs the page locally, and on your network for testing on a phone |
| `npm test` | Runs the simulation tests |
| `npm run check` | Type-checks, tests and builds, as the automated checks do |

## Where things are

- `src/sim/pipeline/`: how packets, heat and power move through a grid of modules
- `src/sim/content/`: module definitions and all tuning numbers
- `src/sim/combat/`: horde simulation, currently the stress test
- `src/render/` and `src/app/`: PixiJS view and the page

`src/sim` must not use browser features. `npm run typecheck` enforces this.
