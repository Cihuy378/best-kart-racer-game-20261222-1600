// main.ts — hand-in program for Lantern Loop Grand Prix.
//
// Copies the static game and its screenshots into the output folder,
// then asks the kit's vendor library to build the dossier the judge
// reads. The output folder itself is never removed: on the grader it
// is a bind mount, so we only create directories and copy into them.

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

function copyTree(from: string, to: string): number {
  mkdirSync(to, { recursive: true });
  let copied = 0;
  for (const entry of readdirSync(from)) {
    const source = join(from, entry);
    const target = join(to, entry);
    if (statSync(source).isDirectory()) {
      copied += copyTree(source, target);
    } else {
      copyFileSync(source, target);
      copied += 1;
    }
  }
  return copied;
}

function main(): void {
  for (const folder of ["game", "screenshots"]) {
    const source = join(repoRoot, folder);
    if (!existsSync(source)) {
      throw new Error(`missing ${folder}/ next to main.ts`);
    }
  }
  mkdirSync(outputDir, { recursive: true });
  const gameFiles = copyTree(join(repoRoot, "game"), join(outputDir, "game"));
  const shotFiles = copyTree(join(repoRoot, "screenshots"), join(outputDir, "screenshots"));

  // buildDossier returns the dossier's raw JSON bytes; write them as-is
  // so the file matches what the scorer rebuilds, byte for byte.
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(
    `Lantern Loop Grand Prix: copied ${gameFiles} game files and ` +
      `${shotFiles} screenshots, dossier is ${dossier.length} bytes.`,
  );
}

main();
