# poad templates

**Français** · [English](#english)

Des **morceaux réutilisables** à insérer dans un projet [poad](https://poad.io) existant : des pages
d'application, des exemples SQL (politiques RLS, vues, fonctions, requêtes), des modèles de flows et des salons temps
réel. Pour partir d'un
**projet complet**, voir [poadio/demos](https://github.com/poadio/demos).

La console de poad les propose là où on en a besoin :

| Dossier | Dans la console | Dans le MCP |
|---|---|---|
| `pages/` | Applications › Nouvelle page › **Partir d'un gabarit** | `front_get_catalog { section: "templates" }`, puis `front_save { template }` |
| `sql/` | Éditeur SQL › **Partir d'un exemple** | `front_get_catalog { section: "templates:sql" }` |
| `flows/` | Flows › Nouveau flow › **Partir d'un modèle** | `front_get_catalog { section: "templates:flow" }`, puis `flow_save` |
| `rooms/` | Projet › Salons | `room_write_file` avec les fichiers de `content.files` |

## Ajouter un élément = un PR ici

Ajouter un élément se fait par un PR sur ce dépôt. Il n'y a pas de version de poad à publier : quand la CI passe sur
`main`, l'index est publié et les projets le lisent à la relecture suivante (10 minutes au plus). L'engine garde aussi
un instantané embarqué, qui sert quand le projet est hors ligne ou que l'index est injoignable.

Chaque élément est un dossier `<type>/<id>/` qui contient un `manifest.json` :

```json
{
  "type": "page | sql | flow | room",
  "id": "kanban",
  "version": 1,
  "title": { "fr": "Kanban", "en": "Kanban" },
  "description": { "fr": "Au moins 21 caractères…", "en": "At least 21 characters…" },
  "tags": ["kanban", "tâches", "tasks"],
  "min_engine": "0.92.0",
  "license": "MIT"
}
```

Champs propres à chaque type :

- **page** : `category` (`data`, `steering`, `organization`, `content`, `account`, `system`), `order`, `icon`,
  `preview` (une capture `preview.png`, obligatoire). Le contenu est dans `page.json` : `{ page, rebind, fragment }`,
  avec les textes écrits `{ "fr": …, "en": … }`, uniquement des composants `@poadio/ui` et des stores locaux qui
  portent des données d'exemple fictives. Aucune date écrite en dur dans un composant (un calendrier s'ouvre sur
  aujourd'hui) : `checkPageTemplate` le refuse ; les dates des lignes d'exemple des stores restent permises.
- **sql** : `kind` (`policy`, `view`, `function`, `query`). Le dossier contient `example.sql` (ce que l'utilisateur
  insère) et `test.sql` (des assertions pgTAP, avec les aides de poad : `create_user`, `act_as`, `table_has_rls`,
  `function_exposed`…).
- **flow** : le contenu est `flow.json`, une définition au format de l'éditeur de flows de poad, dont le `name` est
  égal à l'id.
- **room** : un salon temps réel, copié tel quel dans `poad/rooms/<id>/` du projet. **Sans code** (de préférence,
  engine 0.93.131 au moins) : `room.toml` seul déclare les règles, l'état, les événements et leurs actions (format :
  `infra/docs/rooms.md`, schéma `@poadio/app-core/schema/room.v1.json`). **En code** : `index.ts` exporte par défaut
  une classe qui étend `DurableObject` et accepte les joueurs par `this.ctx.acceptWebSocket` ; `room.toml`
  (facultatif) dit qui ouvre et qui rejoint (`create`, `join`, `max_players`). `client.ts` (facultatif) est l'extrait
  à coller dans l'application (`poad.rooms.join('<id>', …)`), il ne part pas dans le projet. Dans l'index :
  `content = { files: { "room.toml", "index.ts"? }, client }`. `min_engine` : 0.93.130 au moins (0.93.131 sans code).

`min_engine` désigne la plus ancienne version d'engine qui sait se servir de l'élément. Un engine plus ancien ne le
voit pas.

## Ce que la CI vérifie

Les éléments passent par les vrais validateurs de poad, pas par une copie de leurs règles :

1. `node scripts/validate.mjs` vérifie les manifestes, l'absence de secret et les pages. Pour les pages, il utilise
   `checkPageTemplate` de `@poadio/app-core`, celui que l'engine utilise : la page est appliquée en français et en
   anglais, puis validée et ouverte sans affichage.
2. `node scripts/engine-check.mjs <projet>` tourne sur un engine réel démarré par `poad init` + `poad start` :
   - chaque exemple SQL est joué avec son test pgTAP par `poad test`, dans une transaction annulée ;
   - chaque flow passe le validateur du service flows (`POST /flows/v1/flows/<id>/check`) ;
   - chaque salon est écrit sous le nom `modele-<id>`, construit par l'engine, puis un joueur y entre en WebSocket et
     doit être accueilli ; le salon est effacé ensuite (sauté, sans échec, sur un engine sans salons).
3. Sur `main`, `node scripts/build.mjs` construit `dist/index.json`. La CI le publie sur la branche `publication` :
   - `index.json` : la dernière version, à une adresse stable ;
   - `<commit>/index.json` : une version figée ;
   - `latest.json` : `{ commit, sha256, items }`.

En local, avec un projet poad démarré (`poad run valkey` pour les flows, `poad run renderer` pour les captures) :

```sh
npm ci
node scripts/validate.mjs
node scripts/engine-check.mjs ~/mon-projet-jetable              # ou : … ~/mon-projet-jetable rooms
node scripts/capture-previews.mjs ~/mon-projet-jetable kanban   # pages/kanban/preview.png
```

## Index publié

L'adresse par défaut est `https://raw.githubusercontent.com/poadio/templates/publication/index.json`. Elle se règle
dans le projet (`[catalogs] templates_index` de `poad/config.toml`) ou par `POAD_TEMPLATES_INDEX_URL`.

```json
{ "schema": 1, "commit": "…", "built_at": "…", "repository": "poadio/templates",
  "items": [ { "type": "sql", "id": "rls-proprietaire", "version": 1, "title": {…}, "description": {…},
               "tags": […], "min_engine": "0.92.58", "license": "MIT", "sha256": "…",
               "content": { "kind": "policy", "sql": "…", "test": "…" } } ] }
```

Ce dépôt est public : on n'y met jamais de clé, de jeton, d'adresse de projet hébergé ni de donnée personnelle
réelle. Les données d'exemple sont fictives.

Licence : MIT.

---

## English

**Reusable pieces** to insert into an existing [poad](https://poad.io) project: application pages, SQL examples (RLS
policies, views, functions, queries), flow models and real-time rooms. To start from a **complete project**, see
[poadio/demos](https://github.com/poadio/demos).

The poad console offers them where you need them:

| Folder | In the console | In the MCP |
|---|---|---|
| `pages/` | Applications › New page › **Start from a template** | `front_get_catalog { section: "templates" }`, then `front_save { template }` |
| `sql/` | SQL editor › **Start from an example** | `front_get_catalog { section: "templates:sql" }` |
| `flows/` | Flows › New flow › **Start from a model** | `front_get_catalog { section: "templates:flow" }`, then `flow_save` |
| `rooms/` | Realtime › Rooms (coming) | `room_write_file` with the files of `content.files` |

**Adding an item is a pull request here.** No poad release is needed. Once CI passes on `main`, the index is
published, and projects pick it up on their next read (within 10 minutes). The engine also keeps an embedded
snapshot, used when the project is offline or the index cannot be reached.

Each item is a folder `<type>/<id>/` with a `manifest.json`. Every manifest has `type`, `id`, `version`, a `title` and
a `description` in `{ fr, en }`, `tags`, `min_engine` and `license`. Some fields depend on the type:

- **Pages**: `category`, `order`, `icon` and a required `preview.png`. The content is in `page.json`.
- **SQL**: `kind`. The folder holds `example.sql` and a pgTAP `test.sql`.
- **Flows**: the content is in `flow.json`, in the format of the poad flow editor.
- **Rooms**: copied as is into `poad/rooms/<id>/`. `index.ts` is required (a default `DurableObject` class that accepts
  players with `this.ctx.acceptWebSocket`); `room.toml` (`create`, `join`, `max_players`) and `client.ts` (the snippet
  for the application, not copied into the project) are optional. `min_engine` 0.93.130 or later.

**CI checks every item against poad's real validators.**

- Pages go through `checkPageTemplate` from `@poadio/app-core`, the validator the engine uses.
- SQL, flows and rooms run on a real engine started with the CLI:
  - SQL examples run with `poad test` (pgTAP, in a rolled-back transaction);
  - flows go through `POST /flows/v1/flows/<id>/check`;
  - rooms are written as `modele-<id>`, built by the engine, and a player must be welcomed over WebSocket.

On `main`, CI publishes the index to the `publication` branch. Its default address is
`https://raw.githubusercontent.com/poadio/templates/publication/index.json`. A project can override it with
`[catalogs] templates_index` or `POAD_TEMPLATES_INDEX_URL`.

This repository is public: never put a key, token, hosted project address or real personal data in it. Sample data
is fictitious.

License: MIT.
