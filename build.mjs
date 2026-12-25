#!/usr/bin/env node
// Builds one edition of Sons of the Nile out of this source tree.
//
//   node build.mjs --edition stock     (default) itch and GitHub Pages: no portal at all
//   node build.mjs --edition gamepix   GamePix: portal.js brings the SDK up before the bundle
//   node build.mjs --edition playgama  Playgama: Bridge script in <head> plus its config file
//
// The three editions differ in exactly two places: the PORTAL_EDITION stamp in
// index.html and, for Playgama, the script tag the platform requires in <head>.
// Everything else is the same tree, so the ladder cannot drift between portals.
//
// Output: build/<edition>/. Nothing from the repo's own tooling, the tests or the
// build script itself is copied in.

import { cp, mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = dirname(fileURLToPath(import.meta.url));
const EDITIONS = {
  stock: {
    stamp: '',
    // The free build stops at the Medjay Gate. This is what itch and the Pages link
    // serve, and an ads change must never open the campaign up there.
    demo: true,
    head: '  <!-- Stock build: no portal SDK is loaded or requested. -->'
  },
  gamepix: {
    stamp: 'gamepix',
    // The archive live on GamePix is the full campaign, so the portal edition matches it.
    demo: false,
    head: '  <!-- GamePix build: portal.js loads the GamePix SDK before the game bundle. -->'
  },
  playgama: {
    stamp: 'playgama',
    // The portal edition, same as GamePix: the campaign, not the free level.
    demo: false,
    // Playgama requires the Bridge script in <head>, loaded normally, before anything
    // else, and the game must not start before bridge.initialize() resolves.
    head: '  <script src="https://bridge.playgama.com/v2/stable/playgama-bridge.js"></script>'
  }
};

const SKIP = new Set(['.git', 'build', 'build.mjs', 'build_disk.py', 'tests', 'node_modules']);

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const edition = arg('edition', 'stock');
const spec = EDITIONS[edition];
if (!spec) {
  console.error('unknown edition: ' + edition + ' (use ' + Object.keys(EDITIONS).join(', ') + ')');
  process.exit(2);
}

const out = join(ROOT, 'build', edition);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// The tree is copied through a scratch directory outside the repo: node refuses to
// copy a directory into its own subtree, and build/ sits inside it.
const scratch = join(tmpdir(), 'nile-build-' + process.pid + '-' + edition);
await rm(scratch, { recursive: true, force: true });
await cp(ROOT, scratch, {
  recursive: true,
  filter: (src) => {
    const name = src.slice(ROOT.length + 1);
    if (!name) return true;
    const top = name.split('/')[0];
    if (SKIP.has(top)) return false;
    if (top === 'playgama-bridge-config.json') return edition === 'playgama';
    return true;
  }
});

await cp(scratch, out, { recursive: true });
await rm(scratch, { recursive: true, force: true });

// DEMO is a product decision, not an ads one, so each edition states it and the build
// refuses to run if the line it stamps is not there. A portal archive built with the
// free level's cap would silently replace a live campaign listing with the demo.
const gamePath = join(out, 'game.js');
let game = await readFile(gamePath, 'utf8');
const demoLine = '  var DEMO = true;';
if (game.split(demoLine).length - 1 !== 1) {
  console.error('game.js is missing the single "  var DEMO = true;" line this build stamps');
  process.exit(5);
}
game = game.replace(demoLine, '  var DEMO = ' + (spec.demo ? 'true' : 'false') + ';');
await writeFile(gamePath, game);

const indexPath = join(out, 'index.html');
let html = await readFile(indexPath, 'utf8');
if (!html.includes('<!--PORTAL_HEAD-->')) {
  console.error('index.html is missing the <!--PORTAL_HEAD--> placeholder');
  process.exit(3);
}
html = html.replace('<!--PORTAL_HEAD-->', spec.head);
if (!html.includes("const PORTAL_EDITION = '';")) {
  console.error('index.html is missing the PORTAL_EDITION stamp');
  process.exit(3);
}
html = html.replace("const PORTAL_EDITION = '';", "const PORTAL_EDITION = '" + spec.stamp + "';");
await writeFile(indexPath, html);

if (edition === 'playgama') {
  await stat(join(out, 'playgama-bridge-config.json')).catch(() => {
    console.error('the Playgama archive needs playgama-bridge-config.json next to index.html');
    process.exit(4);
  });
}

const bytes = (await stat(indexPath)).size;
console.log('built ' + edition + ' -> ' + out + ' (index.html ' + bytes + ' bytes, stamp "' + spec.stamp + '", DEMO=' + spec.demo + ')');
