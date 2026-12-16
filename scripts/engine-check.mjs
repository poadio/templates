// Contrôle des éléments contre un VRAI engine poad (CI et poste) : un projet poad démarré (poad init + poad start).
//
//   node scripts/engine-check.mjs <dossier du projet>
//
// - sql/<id> : example.sql suivi de test.sql devient poad/tests/templates/<id>.sql, joué par `poad test` (pgTAP,
//   transaction annulée : rien ne reste dans la base). Un cas en échec ou une erreur SQL fait échouer.
// - flows/<id> : flow.json passe POST /flows/v1/flows/<id>/check (le validateur du service flows de l'engine) ; un
//   problème fait échouer.
// Rien n'est écrit sur la sortie qui ressemble à une clé : la clé de service est lue dans poad/secrets.toml et
// seulement envoyée à l'engine local.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repo = new URL('..', import.meta.url).pathname;
const project = process.argv[2];
if (!project) throw new Error('usage : node scripts/engine-check.mjs <dossier du projet poad>');
const toml = (f) => readFileSync(join(project, 'poad', f), 'utf8');
const pick = (text, section, key) => {
  const part = text.split(/^\[/m).find((s) => s.startsWith(`${section}]`)) ?? '';
  return (part.match(new RegExp(`^${key}\\s*=\\s*"?([^"\\n]+)"?`, 'm')) ?? [])[1];
};
// le port de ce poste vit dans poad/local.toml (non versionné) ; les anciens projets l'avaient dans config.toml
const port = (existsSync(join(project, 'poad', 'local.toml')) && pick(toml('local.toml'), 'web', 'port')) || pick(toml('config.toml'), 'web', 'port');
const service = pick(toml('secrets.toml'), 'auth', 'service');
if (!port || !service) throw new Error('projet poad incomplet : [web] port ou clé de service introuvable');
const base = `http://localhost:${port}`;
const ids = (type) => readdirSync(join(repo, type), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
let failed = 0;

// --- SQL
const tests = join(project, 'poad', 'tests', 'templates');
rmSync(tests, { recursive: true, force: true });
mkdirSync(tests, { recursive: true });
for (const id of ids('sql')) {
  const dir = join(repo, 'sql', id);
  writeFileSync(join(tests, `${id}.sql`), `-- poadio/templates sql/${id}\n${readFileSync(join(dir, 'example.sql'), 'utf8')}\n${readFileSync(join(dir, 'test.sql'), 'utf8')}`);
}
let out = '';
try {
  out = execFileSync('poad', ['test', 'templates', '--json'], { cwd: project, encoding: 'utf8', maxBuffer: 64 << 20 });
} catch (e) {
  out = String(e.stdout ?? '');
}
const json = JSON.parse(out.slice(out.indexOf('{')));
const results = json.results ?? [];
for (const f of results) {
  const ok = f.ok === true && !f.error;
  console.log(`${ok ? '✓' : '✗'} sql/${String(f.file).replace(/^templates\//, '').replace(/\.sql$/, '')}  ${f.passed}/${(f.tests ?? []).length} cas`);
  if (!ok) {
    failed++;
    if (f.error) console.log(`    ${f.error.message ?? JSON.stringify(f.error)}`);
    for (const c of f.tests ?? []) if (c.ok === false) console.log(`    not ok ${c.n} - ${c.description ?? ''}${c.diagnostic ? `\n      ${String(c.diagnostic).split('\n').join('\n      ')}` : ''}`);
  }
}
if (results.length !== ids('sql').length) {
  console.log(`✗ ${ids('sql').length} exemples SQL, ${results.length} fichiers joués`);
  failed++;
}
rmSync(tests, { recursive: true, force: true });

// --- Flows
for (const id of ids('flows')) {
  const definition = JSON.parse(readFileSync(join(repo, 'flows', id, 'flow.json'), 'utf8'));
  // Le service flows démarre après Valkey : 502 tant qu'il n'écoute pas, on attend jusqu'à 90 s
  let res;
  for (let i = 0; i < 45; i++) {
    res = await fetch(`${base}/flows/v1/flows/${id}/check`, { method: 'POST', headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' }, body: JSON.stringify({ definition }) });
    if (res.status !== 502 && res.status !== 503) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  const body = await res.json().catch(() => ({}));
  const problems = body.problems ?? [];
  const ok = res.ok && (!problems || problems.length === 0);
  console.log(`${ok ? '✓' : '✗'} flows/${id}${res.ok ? '' : `  HTTP ${res.status} ${body.code ?? ''}`}`);
  if (!ok) {
    failed++;
    for (const p of problems ?? []) console.log(`    ${p.path ?? ''} : ${p.message ?? JSON.stringify(p)}`);
  }
}
console.log(failed ? `\n${failed} élément(s) refusé(s) par l'engine` : '\nTout passe sur l\'engine réel.');
process.exit(failed ? 1 : 0);
