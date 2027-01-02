# Game plan

A top-down looter shooter for the browser. Half the game is engineering a gun and
shield from looted modules on a grid. The other half is taking them on expeditions
to find better parts.

The first version is a **gun builder sandbox**. It tests the riskiest question
first: is building weapons this way fun and deep enough to carry half the game?

## 1. Decisions made

| Topic | Decision |
|---|---|
| Gun model | Projectile pipeline: shots travel module to module and each one changes them |
| Grid | Shaped, rotatable modules with fixed input and output ports |
| Exploits | Loops allowed, limited by heat, power and time |
| Shield | The same pipeline in reverse: incoming hits are processed |
| Combat | Horde shooter |
| Death | Lose that run's haul, keep your equipped gear |
| Loot | Modules, found as loot. A small set is there from the start |
| Upgrades | Each module has one level. Duplicates raise it through common, rare and epic, with 5 stars in each. **At rare and epic it learns something new.** Legendaries are one of a kind and get their own upgrades |
| Where strength comes from | What you build and bring home. Crates only help a good gun along |
| Look | Neon vector, drawn in code |
| Tech | TypeScript and PixiJS |
| Main device | **A phone, held upright.** The game is optimised for mobile first; larger screens get the same game with more room |
| Controls | Touch first, plus keyboard and mouse, both supported from the first version |
| Rebuilding | Only at base, never during an expedition |
| Carried loot | Uses up suit weight, so greed has a cost |
| Shield feeding the gun | Not at first; possibly a rare module later |

### Mobile first

The game must be optimised for mobile. Every screen and feature is designed for a phone held
upright, then checked on larger screens, never the other way round.

- **Design for 375 x 674 pixels.** That is what an iPhone 375 wide has left inside the Claude
  app, after the edges it reserves. Never size anything from the full screen height.
- **Screen space is scarce.** Something new gets a tab or takes over existing space. It does
  not get squeezed in beside what is already there.
- **Nothing important off screen**, and no scrolling to reach a control.
- **One thumb is enough to play.** Press anywhere to move; everything else is automatic.
- **Touch targets are at least 44 pixels**, and nothing depends on hover or a keyboard.
- **60 frames per second on a phone**, with the same number of enemies as on a laptop.
- **The browser tests check the phone layouts**, reserved edges included.

Everything below is a proposal built on those decisions. All numbers are starting
points for tuning.

### Moments

Good news should feel like it. All of this is in `src/ui/motion.css`, and none of it takes up space
or is needed to understand the game.

- **Press and hold for what costs something.** `HoldButton` fills up, and lets go of everything if
  you do. A star takes 0.6 seconds, and a new tier or a legendary upgrade 1.1. A press from a screen
  reader, which can't hold, goes straight ahead.
- **The bigger the step, the bigger the moment.** A star gives sparks. Reaching rare or epic, or
  upgrading a legendary, fills the screen for up to 3 seconds (`Moment`), and a tap skips it. For a tier it names the
  breakthrough.
- **Every find says what it is for**: how far along its module is to the next breakthrough. Getting home names those you
  can now make.
- **One colour per tier everywhere**: blue for rare, purple for epic, orange for legendary.
- **Loot is dealt out one by one, the best last.** Scrap counts up.
- **A green dot leads to whatever you can afford.**
- Phones set to reduce motion get none of the movement, only the button filling up.

In a fight, drawn in `src/render` and never part of the simulation:

- **Enemies burst** into sparks of their own colour, blown away from you. Heavy ones shake the ground.
- **A beaten boss comes apart** in slow motion for a second, then blows up, and only then shows what it left.
- **Rare finds stand in a beam of light**, taller for epic and legendary, and get an arrow at the edge
  of the screen: the two nearest rare ones, and every better one.
- **At most 500 sparks**, where new ones replace the oldest, so a crowd dying at once costs no more.
- Devices set to reduce motion get no shaking, slow motion or flash.

### Words

Every word on screen has to earn its place.

- **Show it if you can**: an icon from `src/icons.ts`, a picture of the module, a bar, a colour or a
  pulse. Whatever turns into a picture keeps a label for screen readers.
- **Then a number with a unit**: "+20 charge", "−15 damage per hit", "Too heavy: 45/40".
- **Then a word or two**: "No barrel", "Already placed". No full stops, and nothing twice.
- **Never** advice, teaching, reassurance, scene setting or jokes. Hazards, bosses and enemies show
  what they do by doing it.
- **Say it plainly where something could be lost**: a save that failed, practice, giving up a haul.

`tests/copy.test.ts` keeps the longest kinds of text short.

### Telling things apart

- **Tapping a module says what it does.** From the list, in the message line at the top; on the grid, by
  opening Details; under Upgrades, by opening its tile.
- **Every level has an emblem and colours** in `src/level-look.ts`, used on the star map and during a
  run. The ring around it has an arc for each stretch, and takes on the colour of the ground there.
- **Danger and locks are drawn, not written**: bars that fill and redden, and a sign for each nest or
  valve left. The words and the exact figure are behind Leave.
- **An upgrade charges the whole tile**, not just its button, and the whole tile goes off.

### Sound

- **Every sound is drawn by code**, from the list in `src/audio/sounds.ts`. There are no files to load,
  and one line changes a sound.
- `BattleSounds` turns each step of a fight into sounds. Heavier shots are deeper, fast guns are
  quieter, and kills in a row rise in pitch. The simulation knows nothing about it.
- **Made for phone speakers**, which play little below 250 Hz. A test checks that every sound can be
  heard on one.
- **The mute button is in the header of every window**, and behind Leave during an expedition, so it
  takes no space of its own. The choice is saved.
- Your own music plays on, and a phone set to silent stays silent, where the browser allows it.

## 2. How the gun works

### Shots are packets

Holding the trigger makes feeders emit **packets**. A packet moves through connected
ports until a barrel fires it into the world. It carries:

- **Charge**: how much energy it holds. A raw slug has 4.
- **Velocity**: a multiplier that starts at 1. It also sets speed and range.
- **Payloads**: pierce, and the four effects: fire, cold, blast and lightning. See [Effects and mixes](#effects-and-mixes).

**Damage = charge x velocity.**

### Three rules that create depth

1. **Generators add, accelerators multiply.** A generator adds 20 charge at
   velocity 1, which dilutes any speed the packet already had. An accelerator adds
   0.25 velocity.
2. **Splitting conserves charge.** A splitter divides a packet; it never copies it.
3. **Work costs heat and power.** Both costs scale with the damage a module adds, so
   there is no free damage. A clever build gets more from the same budget.

What those rules produce, for one slug at normal working temperature:

| Layout | Damage | Why |
|---|---|---|
| Generator, then accelerator | 30 | The accelerator multiplies the full charge |
| Accelerator, then generator | 25 | The added charge dilutes the velocity |
| Generator, then split | 24 total | The charge is shared out |
| Split, then a generator pass for each half | 44 total | The flat bonus applies twice, at twice the heat and generator time |
| Generator and accelerator, looped 5 times | 184 | Five separate shots through the same modules total 150 |

Loops grow steadily, not exponentially, so they are strong without needing an
arbitrary cap.

### Heat

- Each module has its own temperature. Heat spreads to modules that share an edge.
- Cool modules (under 30%) work at 120% output. Hot ones (over 75%) drop to 70%.
- At 100% a module shuts down until it cools to 40%.

This makes placement matter beyond routing: a radiator is only as good as what it
touches, and a hot generator will cook its neighbours.

### Time and jams

- A module handles one packet at a time, for a fixed duration.
- If the next module is busy, the packet waits and the queue backs up.
- A full loop keeps turning, because every packet in it can move at once.
- A packet stuck for 2 seconds bursts, dumping its charge into that module as heat.
  Badly timed loops therefore punish the player instead of freezing the gun.

### Suit limits

- **Weight**: a hard cap on what you can place, shared by gun and shield. Heavier
  loadouts also move more slowly.
- **Power**: idle draw is a hard cap on placement. Firing draws from a battery that
  recharges. When it is empty, modules run at half speed or slower, to match what the
  battery can supply. A flat half speed would have let huge packets grow for free.
- **Build space**: the gun grid starts at 6 x 6 and can be upgraded to 8 x 6, 9 x 7 and
  10 x 8. The shield has its own grid, from 5 x 5 up to 7 x 7. Early builds have to be
  compact, and big loops become possible later.

All of them are upgradeable. Sharing weight and power forces a real choice between
offence and defence.

## 3. Sandbox modules

### Gun: 12 modules to start with, plus conduit tiles

| Module | Size | What it does |
|---|---|---|
| Bullet feeder | 1x2 | Emits 4 slugs per second |
| Explosion generator | 2x2 | Adds 20 charge; runs very hot |
| Accelerator | 1x2 | Adds 0.25 velocity |
| Compressor | 2x2 | Fuses 3 packets into one |
| Splitter | T shape | Divides a packet between 2 outputs |
| Merger | T shape | Joins 2 lines into 1, taking turns |
| Gate | 1x1 | Sends packets one way above a set charge, another way below it |
| Igniter | L shape | Removes heat from neighbours and adds twice as much burn to the packet |
| Long barrel | 1x3 | Fires accurately at long range |
| Scatter muzzle | 1x1 | Light and short range, with a wide spread |
| Radiator | 1x2 | Vents heat passively |
| Coolant pump | 1x2 | Cools neighbours strongly, but uses power |

The **gate** makes loops usable: circulate a packet until it reaches a chosen charge,
then release it. The **igniter** turns the main cost, heat, into a resource. These two
should produce the most inventive builds.

### Shield: 4 modules to start with, plus shared parts

An incoming hit becomes a packet with the hit's damage as its charge. Whatever is left
when it reaches the suit is taken as health damage. In a shield, any output that leads
nowhere is the way to the suit.

| Module | What it does |
|---|---|
| Collector | Takes hits into the grid. Up to 6 can wait; after that, hits go straight to health |
| Absorber | Removes up to 15 charge and turns it into heat. Handles 2 hits a second |
| Delay coil | Holds up to 6 packets for 1.5 seconds each, to smooth out bursts |
| Reflector | Fires what remains at the nearest enemy. Runs hot |

Splitters, mergers, gates and cooling work in both grids. Splitting a big hit across
several absorbers is the same trick as splitting before a generator, so what players
learn in one builder carries over to the other.

A hit stuck in a jam reaches the suit in the end, so jamming is no defence. Gun and shield
draw on the same battery, so heavy blocking can slow the gun down.

Hordes test this well: many small hits strain the queue, while large hits strain
absorption.

### The full set

Every module gets a strength, a cost you feel, and a situation where it is the wrong pick.
All of them are available from the start until the set is complete. Unlocks, upgrades and a
storyline are layered on after that.

**Group 1, built:**

| Module | Size | Strength | Weakness |
|---|---|---|---|
| Warhead | 1x2 | Turns half the direct damage into a blast around the first enemy hit | The two smaller hits each lose damage to armour |
| Chiller | 1x1 | Slows enemies, small ones the most, which saves close-range guns | Forces its heat into whatever it touches; mines suffer, as fewer enemies walk onto them |
| Rail barrel | 1x4 | Goes through one more enemy for every 0.25 velocity above 1 | Long and heavy; slow shots go through nothing and fall short |
| Nova ring | 2x2 | A shockwave hits everything within 120 units | Half damage, and shooters stay out of reach |
| Mine layer | 1x2 | Leaves shots behind you as mines that hit everyone near | 65% damage, and no reach, so useless unless enemies chase you |

**Group 2, built:**

| Module | Size | Strength | Weakness |
|---|---|---|---|
| Heavy feeder | 2x2 | One big slug a second, good against armour and worth accelerating | Fewer packets, so generators add less; wasted on swarms, unless the barrel hits several at once |
| Heat feeder | 1x2 | Slugs are up to 4 times as fast when hot | Half speed when cold |
| Furnace accelerator | 1x2 | Adds up to 1 velocity from 80% heat, and makes no heat itself | Adds 0.1 when cool, so it needs hot neighbours |
| Resonator | 1x2 | Adds 0.5 velocity to packets up to 8 steps apart | Adds less to slower guns, and nothing from 20 steps |

The heat feeder and furnace accelerator make a light gun with no cooling at all, which
nearly matches a cooled one.

**Group 3, built.** These work in both grids, except the heat engine. The delay coil now works
in guns too.

| Module | Size | Strength | Weakness |
|---|---|---|---|
| Crossover | 1x1 | Two lines cross in one cell | If either line jams, both do |
| Overflow valve | 1x1 | Turns packets aside when the way ahead is busy or shut down, so the gun keeps firing | They skip the modules ahead |
| Heat pipe | 1x3 | Carries heat 8 times faster than touching does, to coolers elsewhere | Gets rid of no heat itself |
| Heat sink | 2x2 | Cools better than a radiator at the start of a fight, and as well for about a minute | Then it is full, and takes minutes to empty; bigger and heavier |
| Heat engine | 1x2 | Turns heat over 50% into battery power, for guns the suit can't keep up with | Never cools enough for the cool bonus |

The heat engine only works in guns. Absorbers make more heat than the power they use, so in a
shield it would let blocked hits charge the battery, which is kept for the siphon.

**Group 4, built.** The absorber now takes half a second over each hit, so swarms call for
plates and brutes for absorbers.

| Module | Size | Strength | Weakness |
|---|---|---|---|
| Deflector plate | 1x2 | Takes 4 off each hit, almost instantly | Barely helps against big hits |
| Pulse emitter | 2x2 | Stores damage absorbed by modules it touches, and at 40 throws nearby enemies away | Heavy; no use against shooters, and does nothing until full |

### Effects and mixes

Every effect is a module, so it takes space, weight, power and a place in the line. Four modules each put
one **effect** on the packets that pass:

| Effect | Module | What it does |
|---|---|---|
| Fire | Igniter | Burns, for as much as the heat it takes from its neighbours allows. A cold one adds none |
| Cold | Chiller | Slows |
| Blast | Warhead | Turns half the direct damage into an explosion |
| Lightning | Arc coil, 1x2 | Turns 30% of the direct damage into lightning, which ignores armour and jumps to 2 enemies nearby |

**Mixes** only work on packets that already carry what they need. Any other packet passes through unchanged,
and the module is dead weight. The Results tab and the debugger say so.

| Mix | Needs | What it does |
|---|---|---|
| Wildfire, 1x1 | Fire | Burning enemies that die set 3 others on fire, for 35% of their health |
| Brittle, 1x1 | Cold | Slowed enemies take 35% more damage |
| Plasma, 1x2 | Fire and lightning | Lightning sets fire to everyone it jumps to, for 2.5 times as much as it hits |
| Napalm, 1x2 | Fire and blast | Explosions leave the ground burning for 2 seconds |
| Storm, 1x2 | Blast and lightning | Every explosion throws lightning at 3 enemies around it |
| Shatter, 1x2 | Cold and blast | Explosions hurt slowed enemies twice as much |
| Superconductor, 1x2 | Cold and lightning | Lightning jumps on from one slowed enemy to the next, up to 5 more times |
| Thermal shock, 1x2 | Fire and cold | Hitting a slowed enemy deals all its burn at once, plus half |

- **Order counts**: a mix has to come after what it needs. In a loop it can sit anywhere after the first round.
- **Lines can be mixed**: a compressor fuses packets, and the result carries everything they did.
- **A second one adds nothing.** Upgrades make a mix stronger.
- A loop that builds big shots first gains the most. In a simulated horde, a loop took 77 seconds alone, 67 with
  fire, 56 with lightning too and 51 with plasma as well.
- They only work in guns.

Decided for later:

- Blocked hits charge the battery only through a **legendary** module, the siphon.
- No healing for now. It may become a group of modules used instead of a shield.

Upgrades are planned in [section 7](#7-progress).

## 4. Sandbox features

- **Builder**: drag, drop, rotate, undo and redo. Ports show whether they connect, and
  a blocked placement says why. Builds save locally and export as a shareable code.
- **Bench test**: simulates 30 seconds of fire after every change and reports damage per
  second, peak heat, power use and the busiest module. It runs the real simulation, so
  its numbers match combat. Shorter tests missed guns that overheat later on.
- **Shield builder**: a second tab in the builder, with its own grid, history, saves and codes.
  Its test attacks the shield with many small hits, then with few big ones, while the gun
  fires, and reports the share of damage blocked. The debugger only shows guns so far.
- **Pipeline debugger**: replays the bench test's 30 seconds, with pause, slow motion, steps
  in both directions, a heat overlay, and any packet's history through each module. It
  lists everything that goes wrong, names the module at fault and jumps to the moment.
- **Firing range**: static, moving and grouped dummies, one tap away from the builder. It
  shows live damage beside the bench test's figure, plus battery and heat. While a gun
  charges up or recovers from overheating, a ring around the player fills until it fires.
- **Horde test**: three enemy types with adjustable numbers and toughness, arriving from
  all sides. Afterwards it shows where the gun's damage went: enemies, misses, more than
  was needed to kill, or armour. It also shows how much the shield blocked. Each enemy tests something different:

  | Enemy | What it does | What it punishes |
  |---|---|---|
  | Swarmer | Rushes in, in large numbers | Slow, heavy shots, as most of the damage is wasted |
  | Shooter | Keeps its distance and fires slow shots | Short range |
  | Brute | Slow, with armour that takes a set amount off each hit | Damage split into weak hits. Burn ignores armour |

  An automatic player confirms this in the tests, by fighting each horde with several guns.
- **Upgrades**: gun and shield grid sizes, weight and power caps, with early, mid and late-game presets.

### Controls

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD, or hold and drag | Hold and push anywhere |
| Aim and fire | Automatic | Automatic |
| Place a module | Drag | Drag, with the module shown above the finger |
| Rotate | R or double-click | Double tap, on-screen button, or tap the button with a second finger while dragging |
| Inspect | Hover | Tap |
| Move around the grid | Scroll and drag | Pinch and two-finger drag |

- The gun always fires at the nearest enemy by itself, so the skill is in building it and in
  where you stand. It leads moving enemies and holds fire until shots could reach them.
  Slow guns start charging early enough to be ready. The current target is marked.
- Nothing may depend on hover or a keyboard shortcut alone.
- Touch targets are at least 44 pixels, so the grid zooms on small screens.
- Everything also works with the phone held sideways, with a narrower module list so every
  grid cell stays finger-sized.
- On phones, tabs switch between the module list, the selected module and the results, so
  each gets enough room. Nothing important may sit off screen.
- Phones and the apps showing the page can reserve over 130 pixels of screen height. Layouts
  share out what is left, and the browser tests reserve those edges too.

## 5. Technical design

```
src/
  sim/        Pure game logic: no graphics, no browser APIs
    pipeline/   Grid, ports, packets, heat, power (used by gun and shield)
    combat/     Player, enemies, projectiles, collisions
    content/    Modules, enemies, levels and loot, defined as data
  render/     PixiJS combat view
  ui/         Builder, debugger and menus (Preact, with an SVG grid)
  storage/    Saves, and the one place that knows where they are kept
  app/        Game loop, input
```

- **Simulation is separate from graphics.** It can run in tests, in the bench test and
  in automated balance checks.
- **Saves go through one small interface**, `Store` in `src/storage/store.ts`. For now it is the browser's local
  storage. Keeping them anywhere else takes another `Store`, and no changes to the game.
- **Fixed 60 steps per second, with seeded randomness.** The same build and inputs
  always give the same result.
- **Two-phase updates.** Every module decides its action, then all actions apply
  together. Otherwise results would depend on the order modules were placed.
- **Modules are data plus a small behaviour function.** New ones should not require
  engine changes.
- **Projectile limit without lost damage.** Near the limit, barrels fire fewer,
  stronger projectiles.
- **Performance target**: 500 enemies and 3,000 projectiles at 60 fps on a mid-range
  laptop, using pooled objects and grid-based collision checks. On a mid-range phone,
  the same 500 enemies with a limit of 1,000 projectiles. Enemy numbers stay equal so
  difficulty does not depend on the device.
  Measured in step 1 on the owner's phone: a steady 60 fps at the full phone load, with
  logic and drawing together under 1 ms per frame.
- **One input layer.** Mouse, keyboard and touch all become the same actions (move,
  place, rotate), so game logic never knows which device is in use.

Tooling: Vite for builds, Vitest for simulation tests, Playwright for builder
tests with both mouse and emulated touch.

## 6. Build order

| Step | Deliverable | Done when |
|---|---|---|
| 1. Setup | Project, tests, automated checks, and a rendering stress test | The laptop and phone targets are met with placeholder shapes, checked on a real phone |
| 2. Pipeline | Grid, packets, heat, power and all 12 gun modules, without graphics | Every row of the damage table in section 2 passes as a test, and no layout can freeze the simulation |
| 3. Builder | Drag-and-drop grid, suit limits, saves, bench test | A working gun can be built from an empty grid using only the interface, by mouse and by touch |
| 4. Firing range | Movement, automatic aim, thumbstick, projectiles, dummies | Range damage matches the bench test, and both control schemes are comfortable |
| 5. Debugger | Stepping, heat overlay, packet history | You can see why a given build jams or overheats |
| 6. Horde test | Three enemies, adjustable waves | Different builds clearly suit different waves |
| 7. Shield | Second grid and 4 shield modules | It reuses the gun's pipeline code without a separate copy |
| 8. Full module set | The 16 modules in section 3, in groups | Each has a horde or a build it is right for, and one it is wrong for |
| 9. Tuning | Automated build search, playtest | The checks below are answered |
| 10. Expedition | One map with three zones, crates, exits and carried loot | A run takes 3 to 5 minutes, and going deeper is a real decision |
| 11. Collection | Starting set, crates, and a builder that only offers what you have found | You can go from the starting set to a gun built from loot |
| 12. Stars and tiers | Duplicates raise modules, on a workshop tab | An upgrade can be made in a tap and a hold on a phone |
| 13. Boosts | Crates give boosts for the run and their guards drop the loot, then electricity and pairs, then balance | Two runs with the same gun feel different, and good boosts get about two in three home from the deepest zone |
| 14. Bosses | Three, each with its own attacks, in a lair beyond the core | Each asks for a different build, and good gear beats it with boosts |
| 15. Legendaries | Found on bosses. The first five, with upgrades that change their name | Each one changes how you build |
| 16. Suit and grids | Bought with scrap and cores | The upgrade screen's free settings are only left in the test lab |
| 17. Star map and the Rim | A map of levels, the first cluster of three, a boss on each, and the story in one file | A new player can go from the first level to the third with the first suit |
| 18. Threat | Each cluster can be made harder without end, once all of it is beaten | There is always a level that is a challenge and worth it |
| 19. The Furnaces | Three levels about heat | Its levels play differently from the Rim |
| 20. The Ironworks | Three levels about armour | The same |
| 21. The Deep | Three levels of cold and dark, and the last boss | The old map is gone, and every module has a level of its own |
| 22. Effect modules | Every effect and mix is a module, and crates strengthen what the gun has | Each mix beats the same gun without it, and all levels are as hard as before |
| 23. Pacing | A simulated player that goes through the whole game, and a barrier at the end of each cluster | Every simulated player finishes, and is sent back to farm along the way |
| 24. Moments | Holding to upgrade, and something to see for upgrades, loot and choices | Reaching a new tier feels like an event, and every screen still fits a small phone |
| 25. Combat effects | Sparks, boss deaths, and finds you can spot from afar | Beating a boss feels like the high point of a run, and it still runs at 60 frames per second on a phone |
| 26. Sound | Fights, upgrades, loot and building, and a mute button | You can tell a heavy gun from a fast one with your eyes shut, and an hour of it doesn't annoy |
| 27. Clarity | What a module does on tapping it, an emblem for each level, and whole tiles that go off | You know what a module does and where you are without reading a manual |
| 28. Fewer words | Every text cut, shortened or turned into a picture | You can play from start to finish without reading a sentence |
| 29. Breakthroughs | Upgrades that change what a module does, smaller boosts, parts in crates, and hunting | Most trips home bring an upgrade you can feel, and a stronger gun comes from the workshop, not from crates |
| 30. Hazards that hurt | Blows that no shield stops, each with an ailment, on every level after the Rim and from every boss | You have to dodge in the best gear there is, and a player who dodges wins as often as before |

The automated search tries thousands of random and improved builds without graphics. It
flags modules that are never worth using and builds that beat everything else.

`npm run balance -- 240` runs it for 240 seconds on each mix of grid, suit and horde. For every
module it compares the best build that needs it with the best that doesn't have it. The builds it
finds are saved in `tools/balance/results`.
Add a filter and a module, as in `npm run balance -- 120 mid-brutes igniter`, to try only builds
using that module. The full search can overlook the rarer ones.

### Is the sandbox good enough to continue?

- At least 4 clearly different builds work at the same suit limits.
- Playtesters keep rebuilding without being asked to.
- Someone finds a strong build that wasn't planned for.
- New players make a working gun within 5 minutes.

If these fail, change the pipeline rules before building expeditions.

## 7. Progress

### The loop

Build at base, go on an expedition of 3 to 5 minutes, pick up loot, then leave with it or push
deeper. Back at base, upgrade and rebuild.

- **A star map of levels.** Each has three stretches, every one more dangerous than the last, and a boss
  at the end. See [Levels](#levels).
- **Exits in every stretch** bank the haul. Dying loses the haul, but never your gear.
- **Loot is heavy.** Picked-up modules slow you down like the ones you wear, so greed makes the
  way out harder.
- **Crates give boosts** that last until the run ends. **Their guards carry the loot**: the last one to
  fall always drops a module, and in the hardest stretches sometimes a core. Others drop modules too,
  but less often.
- **Choosing a level is choosing what to look for**, as each has only a few modules of its own.
- **Danger rises slowly from the start.** Enemies get tougher and more numerous, hit harder, and drop more scrap
  and better modules. It is 9% up after a minute, 51% after four and doubled after about six and a half. Long runs pay,
  but in the end nobody can stay.
- The first builder stays, as a **test lab** where everything is unlocked. It keeps its own work,
  and expeditions from there are practice: nothing found is kept. The Builds dialog switches
  between it and your gear.

### Levels

Twelve levels in four clusters, one after another.

- **A level is beaten by defeating its boss and getting home.** That opens the next. Leaving earlier keeps
  what you carry, but opens nothing. Beaten levels can be played again.
- **They are meant to take 5 minutes or more**, and you can stay longer for more, as danger rises.
- **Every module has one home level**, so each level has a focused set.

| Cluster | Level | Design | Boss | Modules |
|---|---|---|---|---|
| Rim, swarms | Landing | Open ground | Sentry | Bullet feeder, scatter muzzle, splitter, long barrel |
| | Nests | A nest in each stretch keeps spawning, and the lair is shut until all three are destroyed | Broodmother | Generator, igniter, mine layer, arc coil |
| | Hive | Narrow and crowded, with carriers that burst into swarmers | Hive | Collector, absorber, deflector plate, reflector |
| Furnaces, heat | Ash Fields | Vents erupt under whoever steps on them, and guns cool a third slower | Bellows | Radiator, coolant pump, heat pipe, heat sink |
| | Pipeworks | Narrow. Hold 3 valves while enemies close in and steam bursts out around you, or the lair stays shut | Governor | Accelerator, merger, gate, plasma |
| | Kiln | Molten channels cross the way and flare up by turns, and guns cool a third slower | Kiln | Heat feeder, furnace accelerator, wildfire |
| Ironworks, armour | Scrapyard | Wrecks block shots, yours and theirs, and sparks jump from the ground | Crane | Heavy feeder, compressor |
| | Assembly Line | Moving belts carry you, enemies and loot to a press at one end | Foreman | Crossover, overflow valve, warhead |
| | Ram | Trains charge through wherever you are heading, and through whoever is in the way | Ram | Rail barrel, napalm, storm |
| Deep, cold and dark | Frozen Sea | Ice: you go faster but slide, and so do enemies. Icicles come down. Snow around crates and exits gives grip. Guns cool half as fast again | Glacier | Chiller, nova ring, brittle, thermal shock |
| | Blackout | You only see what is near or lit, and the gun only aims at that. Flares blind you | Lantern | Delay coil, pulse emitter, superconductor |
| | Heart | Each beat sends a wave down the level, with one gap | Heart | Resonator, heat engine, shatter |

**Threat.** Once every level of a cluster is beaten, all of it opens at Threat 2. Beating all of it there opens
Threat 3, and so on **without end**. The buttons are beside the level's name on the star map, and any Threat you have
opened can be played again. Each step, on top of the last:

| | Each step of Threat |
|---|---|
| Enemy and boss health | ×1.6 |
| Damage they do | ×1.25 |
| Scrap | +80% of what the level pays at first |
| Chance of a rare, of an epic | +10 and +1.2 points |
| Cores | One more from the boss every second step, and more often from guards |

- **Health and damage grow faster than any gun can**, so everyone meets a Threat they cannot beat. In simulated runs, a
  strong ready-made gun and shield with every module finished, but no legendaries, beat Landing at Threat 12 but not at
  14, and the Hive at 6 but not at 8. Players can build better ones.
- **Standing still never pays.** In the same gear it is safe on Landing at Threat 1, but brings in less than 200 scrap in
  half an hour, where a trip of 4 minutes brings in several hundred. It ends after about 22 minutes at Threat 4, 13 at
  Threat 8 and 2 at Threat 12.
- **The aim**: the Rim at Threat 4 should be about as hard as the Deep at Threat 1, and pay as well.

**Shields are for shots and touches. Everything else has to be dodged.** What a level does to you, and what bosses do
besides shooting, are **blows**:

- **No shield stops a blow.** It takes the same health on every level and at every Threat, 14 to 45 out of 100, as
  better gear would make it harmless otherwise. Plating still helps.
- **Each leaves you with one ailment**, which is drawn on the ground before it lands, on your ship afterwards, and beside
  the hazard on the star map:

| Ailment | What it does | For | Level hazard | Bosses |
|---|---|---|---|---|
| On fire | 5 health a second | 3 s | Vents, lava | Bellows, Kiln, Heart |
| Shield down | The shield catches nothing | 3 s | Steam | Sentry, Governor |
| Gun jammed | The gun stops | 3 s | Sparks | Crane, Ram |
| Stunned | You can neither move nor shoot | 0.9 s | Presses, trains | Foreman, Ram, Heart |
| Frozen | 40% slower | 2 s | Icicles | Broodmother, Glacier |
| Blinded | You see 110 units, and the gun no further | 4 s | Flares | Lantern |
| Dizzy | You walk another way than you steer, and it swings back | 2.4 s | Waves | Hive, Heart |

- **A level teaches its boss**: its hazard leaves the same ailment as one of the boss's attacks. The Rim has no hazards.
- **Walking on without looking is no dodge.** Trains, icicles and the like aim at where you are heading as well as where
  you are, and the gap in a wave is never where you stand.
- **Every blow can be dodged by the heaviest build**, and one can't lead to the next: none lands within half a second
  of the last or while you are stunned, and you can't be stunned again for 3 seconds.
- Standing still in a hazard kills within 5 to 45 seconds, whatever you wear. Before, a good shield took all of it.
- In simulated runs, a player who takes 0.3 seconds to notice a mark and then steps aside wins about as often as before
  in the same gear.

**Everything on a level that hurts you hurts enemies too**, so it can be turned against them:

- **Vents** erupt every 5 seconds after a warning of 1.2, or as you step on them, and fling you off. They take half the
  health of any enemy on them.
- **Channels** are safe for 3 seconds and hot for 1.9, and set fire to enemies that cross while hot.
- **Valves** take 12 seconds of standing near, and slip back slowly when you leave. Enemies come 2.6 times as fast
  meanwhile. The steam at the end takes 70% of the health of every enemy around, and doesn't hurt you.
- **Cinders**, the new enemy, blow up a moment after they die, and can set each other off.
- **Wrecks** stop every shot and everyone on foot. Blasts and shockwaves reach around them. The gun picks somebody it
  can hit, and holds its fire when there is nobody.
- **Belts** carry whatever is on them at a little less than the slowest walk. The press at the end comes down every 2.6
  seconds and takes 80% of the health of enemies under it. Loot stops just short of it.
- **Trains** come every 6.5 seconds, after showing their way for 1.15, and take 80% of the health of enemies they hit.
  They leave you alone while you wait at a crate or an exit.
- **Bulwarks**, the new enemy of the Ironworks, give 3 armour to everyone else near them.
- **Ice** is 20% faster than walking, and takes about a second to stop or turn on. Snow is as firm as anywhere else.
- **In the dark**, the gun aims at whoever is within 250 units, on fire, or was hit in the last 1.6 seconds. Shots,
  explosions, crates and whatever could hurt you give light.
- **Steam, sparks, icicles and flares** come down every 6 seconds or so: one where you are, one where you are heading and
  one or two nearby. They take 35 to 50% of the health of enemies, and never land where you have to wait.
- **Waves** come every 7.5 seconds with a gap to one side of you, which the slowest build can reach. They take 60% of the health
  of enemies outside it, and leave you alone while you wait at a crate or an exit.
- **Stalkers**, the new enemy of the Deep, swell up and then leap at where you were. Stepping aside is enough.
- None of it counts against bosses for more than it would against a brute, and none of it reaches a crate or an exit.

How long each takes is under [Pacing](#pacing).

**The story is in one file**, `src/story.ts`: every name of a cluster, level and boss, and room for a line
before and after each level. Those are all empty for now, and then take up no space. Nothing else depends on it, and saves only remember ids that are never shown, so it can all be rewritten freely.
A line or two shows before a level and after beating it, and never has to be waited for.

### Boosts

Stand on a crate, and choose 1 of 3 boosts, or **a part to take home instead**: help now, or getting stronger for good.
Each boost has 3 levels, and choosing it again raises it. Each stretch has 5 or 6 crates, the first near the start.

The part is a module from this stretch, twice as likely to be rare or epic as one you find lying around. If you are
[hunting](#breakthroughs) for a module, every part is that one. It weighs on you like any other loot, and is lost if you fall.

| Boost | For each level | Offered |
|---|---|---|
| Overclock | The whole gun runs 10% faster, cooling included | Always |
| Heavy rounds | Shots deal 12% more damage, burn included | Always |
| Twin shot | A second shot beside the first, with 12% of its damage | Always |
| Drill | Shots go through one more enemy | If shots fly |
| Plating | Hits hurt 10% less | Always |
| Light feet | You move 8% faster | Always |
| Patch up | Restores 35 health, once | If hurt |
| Stoke | Fire burns 25% hotter | If the gun makes fire |
| Deep freeze | Shots are 30% colder, so enemies stay slow for longer | If it makes cold |
| Wide blasts | Explosions reach 12% further | If it makes explosions |
| Chain | Lightning jumps to one more enemy | If it makes lightning |
| Catalyst | Every mix is 20% stronger | If it has a mix |

- **Crates help a gun along, and never stand in for a better one.** They used to multiply damage by up to 5, which drowned
  out what you had built. All of them together now come to about 2.5.
- **None of them cools the gun.** Coolant did, and was worth more than anything you could build. Heat is a puzzle for the grid.
- **Crates never add an effect**, only strengthen those you built. The grid decides what your gun does.
- **If your gun has effects, one of the 3 is for them** until those are all at their highest level. The crate says which
  module it helps.
- **No boost has a catch**, and none makes a gun overheat or jam more for each shot, as you can't
  rebuild it out there.
- **None is ever useless.**
- **Deeper crates are better**: some boosts there go up two levels at once.
- Effects are a share of the damage, never a chance for each hit, so fast and slow guns gain alike.
- Wildfire grows with the health of enemies, so tougher enemies alone would never outgrow it. That is why danger also
  makes enemies hit harder, by half as much as it toughens them. Each cluster hits harder than the last too (`FEROCITY`),
  or upgraded shields would outgrow it. With all the plain boosts a map can give, staying ends
  within about 15 minutes for the first gun.

### Bosses

A boss waits in **the lair**, at the top of every level. No crate or exit is in there, so facing it is a
choice, but only beating it opens the next level.

| Boss | What it does | Below half health, it adds | Bring |
|---|---|---|---|
| Sentry | Slow rings and small fans of shots, and two beams that turn | A spiral of shots | Anything. It is the first |
| Broodmother | Lays nests, up to three at once. Fans of shots, and marks that explode | Swarms called to its side | Enough damage to clear nests as well |
| Hive | Rings and fans of shots, marks that explode, and swarms called to its side | A spiral of shots, and shooters | Something that hits many at once |
| Bellows | Breathes in to drag you close, then sets off the ground around it. Fans of shots | Breathes out to push you off, then a spiral of shots | A light build, that can run in time |
| Governor | Walls of shots with one gap, marks that explode, and cinders called to its side | More walls, and faster | Damage while you line up with the gap |
| Kiln | Marks the ground under you and around you, which then explodes, and spirals of shots | Lines of explosions all around | A light build |
| Crane | Drops wrecks on you, which stay, and rings and fans too thick to dodge | More wrecks at once, and a spiral of shots | Hide behind what it dropped. It crushes wrecks it walks into |
| Foreman | Moves the floor under you, and stamps every other square. Calls a bulwark at a time to armour it | A spiral of shots while the floor moves | Something that hits many at once, for the bulwarks |
| Ram | Shows a line, then charges along it and throws out shots. Lines of explosions and wide fans | Four quick charges in a row | Heavy hits or burn, as it is armoured |
| Glacier | Explosions under you and in a ring around you, with safe ground between, on ice. Rings and fans of shots | Stalkers called to its side, and a spiral of shots | Something accurate, as you will be sliding |
| Lantern | Puts out its light and goes around you. Fans and rings of shots, and marks that explode | It hides more often, and moves faster | Burn, which gives it away in the dark |
| Heart | Never moves. Beams that turn around it, walls of shots, stamps, and stalkers | Lines of explosions, and a spiral of shots | Damage while you keep walking |

- **You know who waits before you set out**, so you can build for it.
- **Shots are for your shield. Marks, beams, charges and running into a boss are blows**, which no shield stops.
- **Every attack gives a warning**, and they come in the same order, so a boss can be learned. Even the
  heaviest build has time to walk off marked ground.
- **Lots of health**, and tougher with danger like everyone else, apart from those that guard the way on. Boosts that take
  a share of health treat a boss as a brute.
- **It only fights while you are in the lair.** Step out and it stops, but gets back 5% of its health
  each second.
- Fewer of the usual enemies come meanwhile. When it falls, everything around it falls too, **a way out
  opens**, and it leaves 1 or 2 cores, 1 to 3 rares or better, and plenty of scrap. The last boss of each cluster also leaves
  legendaries, as does any boss at Threat 3 or higher.
- Practice runs in the test lab can start at any boss, with the boosts of a full run.

**The last boss of each cluster is a barrier.** The levels before it should take one or two tries, and this one a few
trips back for better gear:

- **It has far more health**, 7 to 10 times as much as the others of its cluster, on top of what its level adds.
- **It overloads after 90 seconds in its lair**, and then hits twice as hard again every 8 seconds. So the question is how
  much damage your gun does, not how long you can dodge. The clock is beside its name, and only winds back as it mends.
- **It is as tough however long you took to reach it.** Otherwise luck on the way would decide, and not your gear.
- **The rest of its level is no harder than usual**, so it can still be searched for loot without meeting the boss.
- If you fall, the result says how much health it had left, so you can see yourself getting closer.

### Where modules come from

Each has one home level, listed under [Levels](#levels). Everyone starts with some, and with unlimited conduits.

**Finding a module once unlocks it.** You can then place it as often as it fits, on the gun and the
shield. Weight, power, heat and room are what limit a build, not how many copies you own.

You begin with the bullet feeder, generator, accelerator, scatter muzzle, radiator, collector and
absorber. The first gun and shield, radiator included, just fit the first suit.

### Stars and tiers

**Each module has one level**, and every copy you place is at that level. It climbs through three
tiers, **common, rare and epic**, with **5 stars** in each.

- **Duplicates you bring home raise it.** 2 of the same tier fill its bar, and a full bar and some
  scrap add one star. After 5 stars comes the next tier.
- **You always have the best you have found.** A rare one takes over from a common one at once, and
  all that went into the old one counts as duplicates.
- Lower tiers count for less: 11 commons are worth a rare, and 11 rares an epic.
- **Each star adds 8%** of what the module does when new: damage, blocking or cooling. Modules with nothing like that get
  3.5% lighter and thriftier instead. The modules in a gun add to each other.
- **An upgrade never makes anything hotter, heavier or hungrier.** Heat and power go by what a packet would be with new
  modules (`cost` in `src/sim/pipeline/packet.ts`), so all of the gain is yours.
- The workshop says what each upgrade would do for the gun or shield you wear.
- Duplicates of a finished module turn into scrap.

| Tier | Scrap for each step | Scrap for a duplicate of a finished module |
|---|---|---|
| Common | 30 | 5 |
| Rare | 150 | 40 |
| Epic | 600 | 200 |

| Goal | Finds, if all of them are common |
|---|---|
| 5-star common | 9 |
| 1-star rare | 11 |
| 1-star epic | 121 |
| 5-star epic | 1,089 |

Harder levels and a higher Threat drop rares and epics, each worth many commons.

### Breakthroughs

**Every module learns something new on reaching rare, and again at epic.** Stars make a gun better at what it does already.
Breakthroughs make guns work that didn't before, and that is what farming is for.

| Module | At rare | At epic |
|---|---|---|
| Bullet feeder | Slugs with 3 times the charge, so a gun needs no generator | 6 times the charge |
| Explosion generator | Blows off heat in time, so it never overheats | Twice the charge |
| Splitter | Each half gains charge, so splitting again and again pays | 18 charge for each half |
| Igniter | Twice the burn from the same heat | 30 burn even when cold |
| Heat pipe | Gets rid of heat, like a radiator | Whatever it touches never shuts down |
| Mixes, such as plasma | Bring one of their two effects along | Twice as strong |

All 80 are in `src/sim/content/breakthroughs.ts`.

- **None makes an existing gun worse.** `tests/breakthroughs.test.ts` tries each in every ready-made gun and shield.
- **Breakthrough guns** are ready-made, and each is built around one of them: two generators in a row that only the safety
  valve keeps running, or a tree of splitters with nothing else in it. They do 1.5 to 15 times the damage once the module
  they need gets there. They are listed under Builds from the start, as something to work towards.
- **Hunting** is for getting there. Pick a module in the workshop, and the part in every crate is that module, on any level.
  Without that you depend on the luck of the draw.

### Legendaries

- **Found on bosses**, and nowhere else.
- **One of a kind.** Each is found once, only one can be placed, and each does something no other
  module can.
- **The last boss of each cluster has its own**: the siphon from the Hive, the Sunheart from the Kiln and the
  singularity barrel from the Ram. The echo chamber comes from any boss at
  Threat 3 or higher. The phase link comes from the Heart.
- **Your first is certain**, then about one win in three, never one you already have. That
  makes about 13 wins for all five. You have to pick it up and get home with it, like any other loot.
- **Upgraded one by one**, five times each, with cores: 2, 4, 7, 12 and then 20,
  so 45 for each. The first boss leaves enough for the first upgrade.
- **Every upgrade is a choice of stat, and adds its syllable to the name**: power *ka*, cooling
  *ve*, lightness *li*, low power use *no*, speed *zi*. Echo chamber becomes Echo Ka, Echo Kave,
  and so on. The same choices in the same order always give the same name.
- **Choices are permanent**, apart from a very costly reset: 10,000 scrap, and half of the cores are lost.
  In the test lab they are free, so anything can be tried first.

| First legendaries | What they do |
|---|---|
| Siphon | Blocked hits charge the battery: 1.5 energy for each point absorbed by modules it touches |
| Echo chamber | Every fourth packet comes out twice |
| Sunheart | A generator that adds 40 and can't overheat, but heats everything around it |
| Singularity barrel | Shots drag enemies together, a little behind the one they hit |
| Phase link | Joins two spots on the grid with no conduits between them. It has two ends, and works both ways |

All five are built. What was settled along the way:

- **An echo costs heat but no power**, and no packet is echoed more than once. Otherwise a loop could
  make damage without end. In a loop, though, every packet gets its turn.
- **The Sunheart moves the problem.** Bare, it shuts down whatever feeds it and the gun nearly stops.
  With radiators it does the work of two generators for less weight, and with heat engines around it,
  it pays back part of its own power.
- **The singularity barrel does no more damage than others**, but blasts then hit the whole heap. With
  a warhead it scored about half as much again as a scatter muzzle against a simulated swarm.
- **The siphon only works in shields and the other four only in guns.**
- The test lab has all five, and starter builds that show them off.
- The automated search leaves legendaries out, unless told to look at one.

What one upgrade does. Phase link shares cooling, lightness and low power between its two ends.

| Choice | Effect |
|---|---|
| Power | Siphon: 20% more charge. Echo chamber: echoes 30% stronger. Sunheart: 10% more charge. Singularity barrel: drags from 15% further. Phase link: adds 4 damage to each packet |
| Cooling | Sheds 5 more heat per second |
| Lightness | Weighs 3 less |
| Speed | It and everything it touches work 10% faster |
| Low power | Uses 2 less idle power |

- **Weight and power can drop below nothing.** The legendary then makes room for other modules.
- **Speed depends on placement.** Beside the feeder it raises the rate of fire. Beside something that
  was waiting anyway, it does nothing.
- **Power brings heat.** An echo chamber or phase link with nothing but power overheats its starter
  build, and does less than before. With some cooling it does more.

### Materials

- **Scrap**, from every level and from duplicates of finished modules, pays for stars and tiers.
- **Cores**, from every boss, and from guards in the hardest stretches, pay for legendaries.
- **The suit costs both.** Its five parts are upgraded one by one, so you buy what your build needs most.

| Part | From and to | Early steps, scrap | Later steps, scrap | Their cores |
|---|---|---|---|---|
| Weight limit | 45 to 145, by 10 | 80, 160, 300, 500 | 800, 1200, 1800, 2500, 3500, 5000 | 1, 1, 2, 2, 3, 4 |
| Power limit | 20 to 90, by 10 | 100, 250, 500 | 1000, 1800, 3000, 4500 | 1, 2, 3, 4 |
| Battery | 60 to 240, by 30, and 15 more recharge | 100, 300 | 700, 1500, 2500, 4000 | 1, 2, 2, 3 |
| Gun grid | 6 x 6, 8 x 6, 9 x 7, 10 x 8 | 600 | 2500, 6000 | 3, 8 |
| Shield grid | 5 x 5, 6 x 6, 7 x 7 | 400 | 3000 | 4 |

The early steps, 3,290 scrap in all, mostly go during the Rim and the Furnaces. The rest, 45,300 scrap and 46 cores,
last until well after the Heart, with stars and legendaries competing for the same.

- You can't set out with more than your suit carries, and builds say what suit they still need.
- Suits used to be free. Everyone began again with the first one, and what no longer fitted went to the saved builds.
- In the test lab every size is still free.

### Pacing

`npm run pacing` plays the whole game from an empty save, over and over. The simulated player starts with the first gun,
changes it a little after every trip and keeps what is better, spends all it finds, and hunts for what its gun needs most.
After two tries at a level it goes back twice for more. On average, over 8 playthroughs, all of which beat the Heart:

| Level | Tries | Trips back | Minutes in it, with the trips back | Minutes so far | Upgrades of what it wears, out of 14 |
|---|---|---|---|---|---|
| Landing | 1 | 0 | 3 | 3 | 0 |
| Nests | 1.6 | 0.3 | 8 | 12 | 2 |
| **Hive** | 2.1 | 0.8 | 13 | 25 | 3 |
| Ash Fields | 1 | 0 | 4 | 29 | 5 |
| Pipeworks | 1.6 | 0.5 | 9 | 38 | 6 |
| **Kiln** | 2.1 | 1 | 17 | 54 | 7 |
| Scrapyard | 1 | 0 | 3 | 57 | 7 |
| Assembly Line | 1 | 0 | 4 | 61 | 7 |
| **Ram** | 1.1 | 0 | 5 | 66 | 7 |
| Frozen Sea | 1 | 0 | 3 | 70 | 7 |
| Blackout | 1 | 0 | 3 | 73 | 8 |
| **Heart** | 1.6 | 0.5 | 13 | 86 | 8 |

- **The whole game takes it 16 to 26 trips, 19 on average**, or about 1.4 hours of expeditions. Before breakthroughs it took
  35 trips and 3.4 hours. People also build, look around and make mistakes, so they should take longer.
- **Farming pays off.** From the Kiln on, 8 of the 9 trips back that got home brought a new breakthrough.
- **A breakthrough is what gets you past a barrier.** With everything at 5-star rare, the ready-made Recycler loses to the Kiln.
  One star later, at epic, it wins in 4 minutes.
- **The Ram is the weakest barrier.** With more health than it has, a ready-made Recycler at epic could no longer beat it.
- **A ready-made gun can get past every barrier too**, with a grid and modules farmed for long enough: the Heart takes
  nearly finished ones. A better design needs far less, which is the point of the game.
- Simulations run without graphics at about 250 times real speed on each processor core. The steps are the real ones,
  60 a second, as fewer of them would change how guns fire and heat up.

### Later

A group of healing modules, and more legendaries.

## 8. Main risks

| Risk | Response |
|---|---|
| The builder is confusing | Starter builds, the debugger, and clear reasons for every blocked placement |
| One build beats everything | Automated build search, costs tied to damage added, regions that favour different builds |
| Extreme builds hurt performance | Stress test in step 1, and the projectile limit |
| The builder is fiddly on phones | Touch tested from step 3, zoomable grid, module shown above the finger |
| Aiming by thumbstick is weaker than by mouse | Tried, and two thumbsticks felt clunky. The gun now aims and fires by itself on every device |
| Building feels like homework between fights | Quick bench test, saved builds, fast return to combat |
