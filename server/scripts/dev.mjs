import { execSync, spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

// The dev loop. The fast SWC build (scripts/build.mjs, about a second) leaves a
// runnable dist/, so the API starts on it right away instead of waiting for
// tsc's first full type check, which takes minutes and several GB of heap.
// tsc -w runs beside it, reports type errors and writes changed files into
// dist/; each time it finishes a compile, this script restarts the API.
//
// Nothing here watches files itself. node --watch (and --watch-path) is built
// on fs.watch, which on Windows also reports a file being read while NTFS
// keeps last-access times: a virus scan of node_modules, or the API lazily
// loading one of its own modules from dist/, restarted the API for nothing.
// tsc's own "Watching for file changes." after each compile is the signal.
//
// Both children are spawned without a shell, by the node binary running this
// script, so no PATH lookup and no argument concatenation (DEP0190).

const require = createRequire(import.meta.url);
const API_ARGS = ['--require', 'tsconfig-paths/register', 'dist/index.js'];
const TSC_ARGS = [require.resolve('typescript/bin/tsc'), '-w', '-p', 'tsconfig.build.json', '--preserveWatchOutput'];

console.log('[dev] initial build...');
const builtAt = Date.now();
execSync(`"${process.execPath}" scripts/build.mjs`, { stdio: 'inherit' });

let stopping = false;
let api = null;
let tsc = null;

/** Starts the API on what dist/ holds now. */
function startApi() {
  const child = spawn(process.execPath, API_ARGS, { stdio: 'inherit' });
  child.on('exit', (code, signal) => {
    if (api !== child || stopping) return;
    api = null;
    console.error(`[dev] the API stopped (${signal ?? `exit code ${code}`}); it starts again after the next compile.`);
  });
  api = child;
}

/** Stops the running API, if any, and starts it again once it is gone, so the port is free. */
function restartApi() {
  const old = api;
  api = null;
  if (!old || old.exitCode !== null) {
    startApi();
    return;
  }
  console.log('[dev] compiled, restarting the API...');
  old.once('exit', startApi);
  old.kill();
}

/** Whether any source file changed after the SWC build read them. */
function sourcesChangedSince(time, dir = 'src') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() ? sourcesChangedSince(time, path) : statSync(path).mtimeMs > time) return true;
  }
  return false;
}

const stop = () => {
  stopping = true;
  for (const child of [api, tsc]) {
    try {
      child?.kill();
    } catch {}
  }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

startApi();

tsc = spawn(process.execPath, TSC_ARGS, { stdio: ['ignore', 'pipe', 'inherit'] });
let firstPass = true;
createInterface({ input: tsc.stdout }).on('line', (line) => {
  console.log(line);
  if (!line.includes('Watching for file changes')) return;
  // tsc's first pass compiles the same sources the SWC build just did, so the
  // API already runs them; it restarts only for a file saved in between.
  const restart = !firstPass || sourcesChangedSince(builtAt);
  firstPass = false;
  if (restart) restartApi();
});

// Without tsc nothing recompiles any more, while the API keeps answering on the
// old code: say so plainly rather than let the next change silently not land.
tsc.on('exit', (code, signal) => {
  if (stopping) return;
  console.error(
    `[dev] tsc -w stopped (${signal ?? `exit code ${code}`}): changes in src/ are no longer compiled. Restart npm run dev.`,
  );
});
