// Sunpetal Grand Prix hand-in program (Node 22+, standard library only).
//
// The game is the static site under game/ beside this file: plain Canvas
// JavaScript, no build step, no network requests, playable offline. This
// program stages that folder plus screenshots/ into the output directory
// (/output in the grader, MAKEFUN_OUTPUT_DIR locally) and writes the
// dossier.json summary with the vendored make.fun library, so the judge
// reads exactly the files that were raced here.
//
// Local check:  MAKEFUN_OUTPUT_DIR=/tmp/kart2-out node main.ts
// Local play:   node serve.ts   then open the printed address.

import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Scorer caps for this bounty: dossier text budget, at most four screenshots
// of 256 KiB each, and the game tree limits that share the output budget.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function stage(from: string, to: string): void {
  // Clear the previous staging first so a renamed file never lingers in the
  // output and two runs of this program write identical bytes.
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
stage(join(repoRoot, 'game'), join(outputDir, 'game'));
stage(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));

try {
  const dossier = buildDossier(outputDir, caps);
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  console.log(
    `sunpetal-grand-prix-2: staged game/ + screenshots/ into ${outputDir}, ` +
    `dossier.json is ${statSync(dossierPath).size} bytes`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // The dossier library stops at its first refusal; surface it verbatim so a
  // local run shows exactly which cap or rule the entry broke.
  console.error(`sunpetal-grand-prix-2: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
