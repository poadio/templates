// Construit dist/index.json, l'index que lisent l'engine (meta : galeries de la console, MCP) et app-core
// (instantané embarqué). Publié par la CI sur la branche « publication » : index.json (adresse stable) et
// <commit>/index.json (figé).
//
//   { schema: 1, commit, built_at, repository, items: [ { type, id, version, title, description, tags,
//     min_engine, license, preview_url?, sha256, content } ] }
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readItems, ROOT, sha256 } from './lib.mjs';

const items = readItems();
const bad = items.filter((i) => i.problems.length);
if (bad.length) throw new Error(`éléments invalides : ${bad.map((i) => i.dir).join(', ')} (node scripts/validate.mjs)`);
const commit = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
const repository = process.env.GITHUB_REPOSITORY || 'poadio/templates';
const index = {
  schema: 1,
  commit,
  built_at: new Date().toISOString(),
  repository,
  items: items.map(({ folder, manifest: m, content }) => ({
    ...m,
    ...(m.preview ? { preview_url: `https://raw.githubusercontent.com/${repository}/${commit}/${folder}/${m.id}/${m.preview}` } : {}),
    sha256: sha256(JSON.stringify(content)),
    content,
  })),
};
mkdirSync(join(ROOT, 'dist'), { recursive: true });
writeFileSync(join(ROOT, 'dist', 'index.json'), JSON.stringify(index));
console.log(`dist/index.json : ${index.items.length} éléments, commit ${commit.slice(0, 12)}`);
