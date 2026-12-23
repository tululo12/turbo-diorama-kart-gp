// TURBO DIORAMA KART GP — make.fun entry point.
//
// Copies the static game, the review screenshots and shots.json into the
// output directory (MAKEFUN_OUTPUT_DIR, default /output), then writes
// dossier.json with the kit's buildDossier so the scorer sees exactly the
// bytes this entry ships. Safe to run from any working directory and as an
// unprivileged user: the entry root is derived from this file's URL, never
// from process.cwd(), and permissions are relaxed best-effort at the end.

import { cpSync, mkdirSync, readdirSync, statSync, chmodSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps handed to buildDossier, matching the bounty's gate limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntry(): void {
  mkdirSync(out, { recursive: true });
  // The playable game tree (index.html at its root).
  cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
  // Review stills, cover first by name.
  cpSync(join(root, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  // How the stills were captured.
  cpSync(join(root, 'shots.json'), join(out, 'shots.json'));
}

function writeDossier(): void {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
}

// The grader may read the output as a different user (e.g. nobody), so make
// every directory traversable and every file readable. Best-effort only:
// a failure here must never fail the entry itself.
function relaxPermissions(dir: string): void {
  try {
    chmodSync(dir, 0o755);
  } catch {
    /* ignore */
  }
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const path = join(dir, name);
    try {
      if (statSync(path).isDirectory()) {
        relaxPermissions(path);
      } else {
        chmodSync(path, 0o644);
      }
    } catch {
      /* ignore */
    }
  }
}

copyEntry();
writeDossier();
relaxPermissions(out);
process.exit(0);
