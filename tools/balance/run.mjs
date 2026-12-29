// Looks for modules that are too strong or never worth using. See docs/PLAN.md, step 9.
// Usage: npm run balance -- [seconds per trial] [only trials whose name contains one of these, split by commas] [module every build must use]
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { search } from './search.ts';
import { nameOf, TRIALS } from './trials.ts';

const FOLDER = new URL('./results/', import.meta.url);

if (process.send) {
  process.on('message', ({ name, seconds, focus }) => {
    const report = search(TRIALS.find((t) => nameOf(t) === name), seconds, 1, () => performance.now(), focus);
    process.send(report);
  });
} else {
  const [seconds = '120', filter = '', focus] = process.argv.slice(2);
  const waiting = TRIALS.map(nameOf).filter((n) => filter.split(',').some((part) => n.includes(part)));
  const reports = new Map();
  mkdirSync(FOLDER, { recursive: true });
  const workers = Math.min(availableParallelism(), waiting.length);
  let running = workers;
  for (let i = 0; i < workers; i++) {
    const worker = fork(fileURLToPath(import.meta.url), { execArgv: ['--disable-warning=ExperimentalWarning'] });
    let name;
    const next = () => {
      name = waiting.shift();
      if (name) return worker.send({ name, seconds: Number(seconds), focus });
      worker.disconnect();
      if (--running === 0 && !focus) summarise(reports);
    };
    worker.on('message', (report) => {
      reports.set(name, report);
      writeFileSync(new URL(`${name}${focus ? `-${focus}` : ''}.json`, FOLDER), JSON.stringify(report));
      console.log(`${name}: ${report.fights} fights, best ${report.best.score.toFixed(1)}`);
      next();
    });
    next();
  }
}

/** For each module: how close the best build using it comes to the best of all, then how good builds are without it. */
function summarise(reports) {
  for (const kind of ['gun', 'shield']) {
    const names = [...reports.keys()].filter((n) => n.startsWith(kind)).sort();
    if (names.length === 0) continue;
    const share = (name, id, side) => {
      const { best, modules } = reports.get(name);
      return Math.round(((modules[id][side]?.score ?? 0) / best.score) * 100);
    };
    for (const side of ['with', 'without']) {
      console.log(`\nBest ${kind} ${side} each module, as % of the best of all`);
      console.log(''.padEnd(22) + names.map((n) => n.split('-').slice(1).map((w) => w.slice(0, 3)).join('-').padStart(8)).join(''));
      for (const id of Object.keys(reports.get(names[0]).modules)) {
        console.log(id.padEnd(22) + names.map((n) => String(share(n, id, side)).padStart(8)).join(''));
      }
    }
  }
}
