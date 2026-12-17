// Lecture des éléments du dépôt : un dossier par élément, <type>/<id>/manifest.json + son contenu.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = new URL('..', import.meta.url).pathname;
export const TYPES = { pages: 'page', sql: 'sql', flows: 'flow', rooms: 'room' };
export const SQL_KINDS = ['policy', 'view', 'function', 'query'];
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ID_RE = /^[a-z][a-z0-9-]{0,62}$/;
const COMMON = ['type', 'id', 'version', 'title', 'description', 'tags', 'min_engine', 'license'];
const EXTRA = { page: ['preview', 'category', 'order', 'icon'], sql: ['kind'], flow: ['preview'], room: [] };
// Un salon (poad/rooms/<nom>/) : en code (index.ts, room.toml facultatif pour les règles) ou sans code (room.toml seul,
// engine 0.93.131 : état, événements, actions) ; client.ts facultatif. Mêmes règles que l'engine
// (services/functions/src/rooms.ts) : nom, droits create/join, max_players ; la déclaration sans code et la
// construction réelle sont vérifiées par l'engine (scripts/engine-check.mjs).
export const ROOM_FILES = ['index.ts', 'room.toml', 'client.ts'];
export const ROOM_RESERVED = ['api'];
const ROOM_RULE_KEYS = ['create', 'join', 'max_players'];
const ROOM_ROLE = /^[a-z_][a-z0-9_-]{0,62}$/;
const MAX_ROOM_FILE = 64 * 1024;

/** Problèmes de room.toml (clé = valeur, une par ligne : textes, listes de textes, entiers). Vide s'il est bon. */
export const roomRulesProblems = (text) => {
  const out = [];
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([a-z_]+)\s*=\s*(.+)$/.exec(line);
    if (!m) {
      out.push(`room.toml ligne ${i + 1} : « clé = valeur » attendu`);
      continue;
    }
    const [, key, value] = m;
    if (!ROOM_RULE_KEYS.includes(key)) out.push(`room.toml : clé inconnue « ${key} » (${ROOM_RULE_KEYS.join(', ')})`);
    else if (key === 'max_players') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 10000) out.push('room.toml : max_players, un entier de 1 à 10000');
    } else {
      let v;
      try {
        v = JSON.parse(value);
      } catch {
        v = null;
      }
      const roles = typeof v === 'string' ? [v] : v;
      if (!Array.isArray(roles) || !roles.length || roles.some((r) => typeof r !== 'string' || !ROOM_ROLE.test(r))) out.push(`room.toml : ${key}, "anon", "authenticated", "service_role" ou une liste de rôles`);
    }
  }
  return out;
};

const cmpSemver = (a, b) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const loc = (v, min) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join() === 'en,fr' && ['fr', 'en'].every((l) => typeof v[l] === 'string' && v[l].trim().length >= min);

/** Tous les éléments, triés par type puis id : { dir, manifest, content, problems } */
export const readItems = () => {
  const out = [];
  for (const [folder, type] of Object.entries(TYPES)) {
    const base = join(ROOT, folder);
    if (!existsSync(base)) continue;
    for (const d of readdirSync(base, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort()) {
      const dir = join(base, d);
      const problems = [];
      const p = (m) => problems.push(m);
      let m = {};
      try {
        m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
      } catch (e) {
        p(`manifest.json illisible : ${e.message}`);
      }
      for (const k of Object.keys(m)) if (!COMMON.includes(k) && !(EXTRA[type] ?? []).includes(k)) p(`clé inconnue « ${k} » dans le manifeste`);
      if (m.type !== type) p(`type : « ${type} » attendu dans ${folder}/`);
      if (m.id !== d || !ID_RE.test(d)) p(`id : égal au nom du dossier (${d}), minuscules, chiffres et tirets`);
      if (!Number.isInteger(m.version) || m.version < 1) p('version : entier ≥ 1');
      if (!loc(m.title, 3)) p('title : { fr, en }, 3 caractères au moins');
      if (!loc(m.description, 21)) p('description : { fr, en }, 21 caractères au moins');
      if (!Array.isArray(m.tags) || m.tags.length < 3 || m.tags.some((t) => typeof t !== 'string' || !t.trim())) p('tags : 3 étiquettes au moins');
      if (typeof m.min_engine !== 'string' || !SEMVER.test(m.min_engine)) p('min_engine : version x.y.z de l’engine');
      if (m.license !== 'MIT') p('license : MIT');
      if (m.preview !== undefined && (typeof m.preview !== 'string' || !/^[a-z0-9-]+\.png$/.test(m.preview) || !existsSync(join(dir, m.preview)))) p(`preview : fichier PNG du dossier (${m.preview})`);
      let content = null;
      try {
        if (type === 'page') {
          if (m.preview === undefined) p('preview : capture obligatoire pour une page (preview.png)');
          const pg = JSON.parse(readFileSync(join(dir, 'page.json'), 'utf8'));
          for (const k of Object.keys(pg)) if (!['page', 'rebind', 'fragment'].includes(k)) p(`page.json : clé inconnue « ${k} »`);
          content = { page: pg.page, rebind: pg.rebind ?? [], fragment: pg.fragment };
        } else if (type === 'sql') {
          if (!SQL_KINDS.includes(m.kind)) p(`kind : ${SQL_KINDS.join(', ')}`);
          const sql = readFileSync(join(dir, 'example.sql'), 'utf8');
          const test = readFileSync(join(dir, 'test.sql'), 'utf8');
          if (/^\s*(commit|rollback|begin)\s*;/im.test(sql)) p('example.sql : pas de commit / rollback / begin (l’exemple est joué dans une transaction)');
          if (!/\b(ok|is|isnt|results_eq|set_eq|throws_ok|lives_ok|is_empty|has_\w+|table_has_rls|tables_have_rls|function_(not_)?exposed|policies_are)\s*\(/.test(test)) p('test.sql : au moins une assertion pgTAP');
          content = { kind: m.kind, sql, test };
        } else if (type === 'room') {
          if (ROOM_RESERVED.includes(d)) p(`id : « ${d} » est réservé par /rooms/v1`);
          for (const f of readdirSync(dir)) if (f !== 'manifest.json' && !ROOM_FILES.includes(f)) p(`fichier inattendu « ${f} » (${ROOM_FILES.join(', ')})`);
          const files = {};
          for (const f of ROOM_FILES) if (existsSync(join(dir, f))) files[f] = readFileSync(join(dir, f), 'utf8');
          for (const [f, text] of Object.entries(files)) if (text.length > MAX_ROOM_FILE) p(`${f} : ${MAX_ROOM_FILE / 1024} Ko au plus`);
          const code = files['index.ts'];
          const nocode = code === undefined && files['room.toml'] !== undefined;
          if (code === undefined && !nocode) p('index.ts (salon en code) ou room.toml (salon sans code) attendu');
          else if (nocode) {
            if (!/^\s*(\[\[state\]\]|\[on\]|\[\[on\.|\[stores\.|\[timers\.)/m.test(files['room.toml'])) p('room.toml : un salon sans code déclare un état ([[state]]) ou des événements ([on])');
            if (SEMVER.test(m.min_engine ?? '') && cmpSemver(m.min_engine, '0.93.131') < 0) p('min_engine : 0.93.131 au moins pour un salon sans code');
          } else {
            if (!/from\s+['"]cloudflare:workers['"]/.test(code) || !/export\s+default\s+class\s+\w*\s*extends\s+DurableObject\b/.test(code)) p('index.ts : export default class … extends DurableObject (import de cloudflare:workers)');
            if (!/this\.ctx\.acceptWebSocket\(/.test(code)) p('index.ts : les joueurs sont acceptés par this.ctx.acceptWebSocket(server)');
            if (/\bserver\.accept\(\)/.test(code)) p('index.ts : server.accept() cache le joueur à poad (présence, max_players) : this.ctx.acceptWebSocket(server)');
          }
          if (files['room.toml'] !== undefined && !nocode) for (const x of roomRulesProblems(files['room.toml'])) p(x);
          if (files['client.ts'] !== undefined && !new RegExp(`rooms\\.join\\(\\s*['"]${d}['"]`).test(files['client.ts'])) p(`client.ts : poad.rooms.join('${d}', …) attendu`);
          const { 'client.ts': client, ...room } = files;
          content = { files: room, ...(client !== undefined ? { client } : {}) };
        } else {
          const def = JSON.parse(readFileSync(join(dir, 'flow.json'), 'utf8'));
          if (def.name !== d) p(`flow.json : name « ${d} » attendu`);
          if (!Array.isArray(def.steps) || !def.steps.some((s) => s.type === 'trigger')) p('flow.json : au moins une étape trigger');
          content = { definition: def };
        }
      } catch (e) {
        p(`contenu illisible : ${e.message}`);
      }
      const blob = JSON.stringify(content ?? '');
      if (/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.|sk_(live|test)_|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/.test(blob)) p('un jeton, une clé ou un secret semble présent : jamais dans ce dépôt public');
      out.push({ dir, folder, type, manifest: m, content, problems });
    }
  }
  return out;
};
