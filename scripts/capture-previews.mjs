// Captures des pages (pages/<id>/preview.png) par le VRAI rendu de poad : un projet local démarré avec le renderer
// (poad run renderer). Un front jetable reçoit la page de chaque gabarit (le gabarit du dépôt, envoyé à meta), la
// page est ouverte dans Chromium (front_inspect_page), l'image est convertie en PNG de 960 px de large.
//
//   node scripts/capture-previews.mjs <dossier du projet> [id…]
//
// Le front jetable est supprimé à la fin. macOS : conversion par sips ; ailleurs : ImageMagick (magick).
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readItems } from './lib.mjs';

const project = process.argv[2];
const only = process.argv.slice(3);
const toml = (f) => readFileSync(join(project, 'poad', f), 'utf8');
const port = toml('config.toml').match(/\[web\]\s*\nport\s*=\s*(\d+)/)[1];
const key = toml('secrets.toml').match(/^service\s*=\s*"([^"]+)"/m)[1];
const h = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
const api = async (method, path, body) => {
  const r = await fetch(`http://localhost:${port}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} : ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
};
const front = await api('POST', '/meta/v1/fronts', { name: 'Captures des gabarits' });
try {
  for (const it of readItems().filter((i) => i.type === 'page' && (!only.length || only.includes(i.manifest.id)))) {
    const made = await api('POST', `/meta/v1/fronts/${front.id}/pages/from-template`, { template: it.manifest.id, lang: 'fr' });
    const shot = await api('POST', `/meta/v1/fronts/${front.id}/inspect`, { page: made.created.page, as: 'authenticated', wait_ms: 1500, screenshot: { width: 1280, theme: 'light' } });
    const img = shot._images?.[0];
    if (!img?.data) throw new Error(`${it.manifest.id} : pas d'image (${JSON.stringify(shot.screenshot).slice(0, 200)})`);
    const webp = join(tmpdir(), `poad-preview-${it.manifest.id}.webp`);
    const png = join(it.dir, 'preview.png');
    writeFileSync(webp, Buffer.from(img.data, 'base64'));
    if (process.platform === 'darwin') execFileSync('sips', ['-s', 'format', 'png', '--resampleWidth', '960', webp, '--out', png], { stdio: 'ignore' });
    else execFileSync('magick', [webp, '-resize', '960x', png]);
    rmSync(webp);
    console.log(`✓ ${it.manifest.id}`);
  }
} finally {
  await api('DELETE', `/meta/v1/fronts/${front.id}`, { confirm: front.id }).catch((e) => console.error(String(e)));
}
