// Valide chaque élément : manifeste, contenu, et pour les pages le VRAI validateur de l'engine (@poadio/app-core :
// checkPageTemplate, puis la page ouverte sans affichage, stores chargés, comme le fait meta). Les SQL, les flows et les salons
// passent ensuite sur un engine réel (scripts/engine-check.mjs, CI).
import { checkPageTemplate, inspectPageHeadless, newFront, pageTemplateFromItem, restDataClient, applyTemplate } from '@poadio/app-core';
import { readItems } from './lib.mjs';

const items = readItems();
const ids = new Map();
let bad = 0;
for (const it of items) {
  const key = `${it.type}/${it.manifest.id}`;
  if (ids.has(key)) it.problems.push(`id en double avec ${ids.get(key)}`);
  ids.set(key, it.dir);
  if (it.type === 'page' && it.content && !it.problems.length) {
    const t = pageTemplateFromItem({ ...it.manifest, content: it.content });
    for (const p of checkPageTemplate(t)) it.problems.push(p);
    if (!it.problems.length) {
      const r = applyTemplate(newFront({ id: 'gabarit00001', name: 'Gabarit' }), t, { lang: 'fr' });
      const page = r.def.pages.find((p) => p.id === r.page);
      const client = restDataClient({ root: 'http://data', fetch: async () => { throw new Error('aucune requête réseau : les stores d’un gabarit sont locaux'); } });
      const res = await inspectPageHeadless(page, { client, waitMs: 1000, rights: null });
      if (res.timedOut) it.problems.push('page : l’ouverture sans affichage n’a pas fini');
      for (const s of res.stores) if (s.status !== 'ready') it.problems.push(`store ${s.name} : ${s.status}`);
      for (const x of res.texts) if (/undefined|\[object|NaN/.test(String(x.value))) it.problems.push(`${x.component}.${x.prop} affiche « ${x.value} »`);
    }
  }
  if (it.problems.length) {
    bad++;
    console.log(`✗ ${it.folder}/${it.manifest.id ?? it.dir}`);
    for (const p of it.problems) console.log(`    ${p}`);
  } else console.log(`✓ ${it.folder}/${it.manifest.id}`);
}
const count = (t) => items.filter((i) => i.type === t).length;
console.log(`\n${count('page')} pages, ${count('sql')} SQL, ${count('flow')} flows, ${count('room')} salon(s)${bad ? ` — ${bad} élément(s) refusé(s)` : ' : tout est valide'}`);
process.exit(bad ? 1 : 0);
