// Sunset GP: the entrypoint the grader runs (Node 22, standard library
// only). It hands the game in: it copies game/ and screenshots/ from beside
// this file to /output and writes /output/dossier.json with the vendored
// make.fun library, exactly as the kit's RULES.txt asks. Outside the
// grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(dossierProblems(out));
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}

// ---- what is wrong, in plain lines, when buildDossier refuses ----

/** Every problem buildDossier would find in `dir`, one line each. */
function dossierProblems(dir) {
  const problems = [];
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');
  const fmt = (n) => n.toLocaleString('en-US');

  // The game tree: plain files only, within the file and byte caps.
  let entries = 0;
  let bytes = 0;
  let indexBytes = -1;
  const walk = (path, rel) => {
    let items;
    try {
      items = readdirSync(path, { withFileTypes: true });
    } catch {
      problems.push(`dossier: ${rel || 'game/'} cannot be read`);
      return;
    }
    for (const item of items) {
      const child = join(path, item.name);
      const childRel = rel ? `${rel}/${item.name}` : item.name;
      entries += 1;
      if (Buffer.byteLength(childRel) > 1000) {
        problems.push(`dossier cap: game/${childRel} is a path over 1000 bytes`);
      }
      if (item.isDirectory()) walk(child, childRel);
      else if (item.isFile()) {
        const size = lstatSync(child).size;
        bytes += size;
        if (childRel === 'index.html') indexBytes = size;
      } else {
        problems.push(`dossier: game/${childRel} is a link or special file (game/ holds plain files only)`);
      }
    }
  };
  if (!existsSync(gameDir)) problems.push('dossier: game/ is missing');
  else walk(gameDir, '');
  if (entries > 993) problems.push(`dossier cap: game/ has ${fmt(entries)} files and directories (max 993)`);
  if (bytes > 50331648) problems.push(`dossier cap: game/ is ${fmt(bytes)} bytes (max 50,331,648)`);
  if (indexBytes === -1) problems.push('dossier: game/index.html is missing');
  else if (indexBytes > 1048576) problems.push(`dossier cap: game/index.html is ${fmt(indexBytes)} bytes (max 1,048,576)`);

  // The screenshots: 3 or 4 whole PNG or JPEG files, each within its cap.
  if (!existsSync(shotsDir)) {
    problems.push('dossier: screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) problems.push('dossier: screenshots/ holds no image');
    if (shots.length > 4) problems.push(`dossier cap: screenshots/ has ${shots.length} files (max 4)`);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
      }
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > DOSSIER_MAX_BYTES) {
        problems.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(DOSSIER_MAX_BYTES)})`);
      }
      const head = readFileSync(join(shotsDir, name)).subarray(0, 8);
      const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  void DOSSIER_MAX_IMAGES;
  return problems.length === 0
    ? 'main.ts: buildDossier refused, but no problem was found by this report'
    : `main.ts: buildDossier refuses this entry (${problems.length} ${problems.length === 1 ? 'reason' : 'reasons'}):\n${problems.map((p) => `  ${p}`).join('\n')}`;
}
