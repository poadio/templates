// Contrôle des éléments contre un VRAI engine poad (CI et poste) : un projet poad démarré (poad init + poad start).
//
//   node scripts/engine-check.mjs <dossier du projet> [sql,flows,rooms]   (par défaut : tout)
//
// - sql/<id> : example.sql suivi de test.sql devient poad/tests/templates/<id>.sql, joué par `poad test` (pgTAP,
//   transaction annulée : rien ne reste dans la base). Un cas en échec ou une erreur SQL fait échouer.
// - flows/<id> : flow.json passe POST /flows/v1/flows/<id>/check (le validateur du service flows de l'engine) ; un
//   problème fait échouer.
// - rooms/<id> : les fichiers du salon sont écrits sous le nom modele-<id> (jamais celui d'un salon du projet) par
//   PUT /rooms/v1/api/source/modele-<id>, construits par l'engine ; un joueur entre ensuite par le WebSocket
//   /rooms/v1/modele-<id>/essai-modele et doit recevoir l'accueil de poad ; le salon est effacé à la fin. Un engine
//   sans salons (avant 0.93.130) est signalé et sauté, sans échec.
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
const only = process.argv[3]?.split(',');
const want = (kind) => !only || only.includes(kind);

// --- SQL
if (want('sql')) {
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
}

// --- Flows
if (want('flows')) {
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
}

// --- Salons
const roomIds = want('rooms') && existsSync(join(repo, 'rooms')) ? ids('rooms') : [];
const auth = { apikey: service, authorization: `Bearer ${service}` };
const roomsApi = roomIds.length ? await fetch(`${base}/rooms/v1/api/rooms`, { headers: auth }).catch(() => null) : null;
if (roomIds.length && (!roomsApi || roomsApi.status === 404)) console.log(`– rooms : ${roomIds.length} salon(s) non joué(s), cet engine n'a pas les salons (0.93.130 ou plus)`);
else
  for (const id of roomIds) {
    const dir = join(repo, 'rooms', id);
    const name = `modele-${id}`.slice(0, 63); // jamais le nom d'un salon du projet
    const problems = [];
    let room = null;
    for (const file of ['room.toml', 'index.ts']) {
      if (!existsSync(join(dir, file))) continue;
      const res = await fetch(`${base}/rooms/v1/api/source/${name}?file=${file}`, { method: 'PUT', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ content: readFileSync(join(dir, file), 'utf8') }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) problems.push(`${file} : HTTP ${res.status} ${body.error?.code ?? ''} ${body.error?.message ?? ''}`);
      room = body.room ?? room;
    }
    if (!problems.length && room?.status !== 'ready') problems.push(`construction : ${room?.error ?? room?.status ?? 'salon absent'}`);
    if (!problems.length) {
      // Un joueur entre : poad doit l'accueillir (welcome), sans erreur du salon
      const q = new URLSearchParams({ apikey: service, access_token: service });
      const welcome = await new Promise((resolve) => {
        const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/rooms/v1/${name}/essai-modele?${q}`);
        const done = (v) => {
          clearTimeout(timer);
          try {
            ws.close();
          } catch {}
          resolve(v);
        };
        const timer = setTimeout(() => done('aucun accueil en 15 s'), 15_000);
        ws.onmessage = (e) => {
          const m = (() => { try { return JSON.parse(String(e.data)); } catch { return null; } })();
          if (m?.poad === 'welcome') done(null);
          if (m?.poad === 'error') done(`erreur du salon : ${m.code ?? ''} ${m.message ?? ''}`);
        };
        ws.onerror = () => done('connexion refusée');
      });
      if (welcome) problems.push(`entrée d'un joueur : ${welcome}`);
    }
    await fetch(`${base}/rooms/v1/api/source/${name}`, { method: 'DELETE', headers: auth }).catch(() => null);
    console.log(`${problems.length ? '✗' : '✓'} rooms/${id}`);
    if (problems.length) {
      failed++;
      for (const p of problems) console.log(`    ${p}`);
    }
  }

console.log(failed ? `\n${failed} élément(s) refusé(s) par l'engine` : '\nTout passe sur l\'engine réel.');
process.exit(failed ? 1 : 0);
