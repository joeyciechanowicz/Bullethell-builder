// Plays the whole game from an empty save, to see how long everything takes. See docs/PLAN.md, step 23.
// Usage: npm run pacing -- [playthroughs] [most trips in each] [last level] [level to go on from] [every, to list each trip]
// Going on from a level needs an earlier run that got past it, as its saves are kept in results.
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { LEVEL_IDS } from '../../src/sim/content/levels.ts';
import { campaign } from './campaign.ts';

const FOLDER = new URL('./results/', import.meta.url);
const saveAfter = (level, seed) => new URL(`${level}-${seed}.json`, FOLDER);

if (process.send) {
  process.on('message', ({ seed, most, last, from }) => {
    const start = from ? JSON.parse(readFileSync(saveAfter(from, seed), 'utf8')) : undefined;
    campaign(seed, start, last, most, (trip, save) => {
      if (trip.outcome === 'beaten' && trip.threat === 1 && !trip.farming) writeFileSync(saveAfter(trip.level, seed), JSON.stringify(save));
      process.send({ trip });
    });
    process.send({ done: true });
  });
} else {
  const [count = '4', most = '120', last = LEVEL_IDS.at(-1), from = 'none', every] = process.argv.slice(2);
  mkdirSync(FOLDER, { recursive: true });
  const goingOn = from !== 'none';
  const seeds = Array.from({ length: Number(count) }, (_, i) => i + 1).filter((seed) => !goingOn || existsSync(saveAfter(from, seed)));
  const all = new Map(seeds.map((seed) => [seed, []]));
  let running = 0;
  const start = () => {
    const seed = seeds.shift();
    if (seed === undefined) return running === 0 && summarise([...all.values()]);
    running++;
    const worker = fork(fileURLToPath(import.meta.url), { execArgv: ['--disable-warning=ExperimentalWarning'] });
    worker.on('message', ({ trip }) => {
      if (trip) {
        all.get(seed).push(trip);
        if (every) console.log(line(seed, all.get(seed).length, trip));
        return;
      }
      running--;
      worker.disconnect();
      start();
    });
    worker.send({ seed, most: Number(most), last, from: goingOn ? from : undefined });
  };
  for (let i = Math.min(availableParallelism(), seeds.length); i > 0; i--) start();
}

function line(seed, n, t) {
  return [
    `${seed}#${n}`.padEnd(6),
    `${t.farming ? '(' : ''}${t.level}${t.threat > 1 ? ` T${t.threat}` : ''}${t.farming ? ')' : ''}`.padEnd(11),
    t.outcome.padEnd(7),
    `${t.minutes.toFixed(1)}m`.padStart(6),
    `+${Math.round(t.scrap)}`.padStart(7),
    `+${t.cores}c`.padStart(5),
    `has ${Math.round(t.purse[0])}/${t.purse[1]}c`.padEnd(15),
    `g${t.grade.toFixed(1)} s${t.strength.toFixed(0)}`.padEnd(11),
    `${t.gun} & ${t.shield}`.padEnd(34),
    `★${t.stars}`.padEnd(4),
    `hunts ${t.hunted}`.padEnd(26),
    [...t.suitParts, ...t.learned.map((id) => `BREAK ${id}`), ...t.discovered.map((id) => `new ${id}`)].join(', '),
  ].join(' ');
}

/** For each level, on average: trips and minutes until it was beaten, and what was worn by then. */
function summarise(plays) {
  const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN);
  console.log(`\n${'level'.padEnd(8)}beaten  tries  trips back  minutes  in all  grade  strength  trips with nothing new`);
  for (const [i, level] of LEVEL_IDS.entries()) {
    if (!plays.flat().some((t) => t.level === level && !t.farming)) continue;
    const parts = [];
    for (const trips of plays) {
      // Farming at a higher Threat comes later, and doesn't count.
      const won = (id) => trips.findIndex((t) => t.level === id && t.threat === 1 && t.outcome === 'beaten');
      const end = won(level);
      if (end < 0) continue;
      const start = won(LEVEL_IDS[i - 1]) + 1;
      parts.push({ trips: trips.slice(start, end + 1), upTo: trips.slice(0, end + 1) });
    }
    const of = (f) => mean(parts.map(f));
    const minutes = (trips) => trips.reduce((sum, t) => sum + t.minutes, 0);
    console.log([
      level.padEnd(8),
      `${parts.length}/${plays.length}`.padEnd(8),
      of((p) => p.trips.filter((t) => !t.farming).length).toFixed(1).padStart(5),
      of((p) => p.trips.filter((t) => t.farming).length).toFixed(1).padStart(12),
      of((p) => minutes(p.trips)).toFixed(0).padStart(9),
      of((p) => minutes(p.upTo)).toFixed(0).padStart(8),
      of((p) => p.trips.at(-1).grade).toFixed(1).padStart(7),
      of((p) => p.trips.at(-1).strength).toFixed(0).padStart(10),
      of((p) => p.trips.filter((t) => t.stars + t.suitParts.length + t.discovered.length === 0).length).toFixed(1).padStart(14),
    ].join(''));
  }
}
