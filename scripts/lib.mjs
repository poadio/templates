// Lecture des éléments du dépôt : un dossier par élément, <type>/<id>/manifest.json + son contenu.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = new URL('..', import.meta.url).pathname;
export const TYPES = { pages: 'page', sql: 'sql', flows: 'flow' };
export const SQL_KINDS = ['policy', 'view', 'function', 'query'];
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ID_RE = /^[a-z][a-z0-9-]{0,62}$/;
const COMMON = ['type', 'id', 'version', 'title', 'description', 'tags', 'min_engine', 'license'];
const EXTRA = { page: ['preview', 'category', 'order', 'icon'], sql: ['kind'], flow: ['preview'] };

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
