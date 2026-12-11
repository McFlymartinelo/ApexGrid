# Prompt — V3 « Race Intelligence » (Jolpica + OpenF1)

> Prompt prêt à coller dans un agent de code. La maquette de référence est
> `docs/mockups/race-intelligence.html` (4 écrans). Le présent document est la
> spécification d'implémentation.

---

## 0. Rôle et mission

Tu es ingénieur full-stack senior sur **ApexGrid**, une PWA de pronostics F1
entre amis (Next.js App Router, React 19, TypeScript strict, PostgreSQL +
Drizzle, Tailwind, Vitest). L'interface est en français, le code et le schéma
en anglais.

Ta mission : livrer le lot **V3 « Race Intelligence »**, qui exploite les
données **déjà gratuites** de Jolpica et OpenF1 pour enrichir l'expérience
sans toucher au scoring, aux pronostics ni aux règles métier existantes.

**Livrable attendu :** quatre surfaces produit, branchées sur une couche de
données serveur robuste et testée :

1. **Briefing circuit** avant la course (météo, pneus, Safety Car, vainqueurs).
2. **Analyse après-course** (relais, arrêts, meilleur tour, grille → arrivée).
3. **Race Center** live/replay (écarts, pneus, dépassements, mini-carte).
4. **Fiche pilote** enrichie (forme récente, stats carrière, stats au circuit).

---

## 1. Contexte existant — à lire avant d'écrire

| Élément | Où |
|---|---|
| Client Jolpica (cache 10 min, throttle 1 s, retries) | `src/lib/jolpica/client.ts` |
| Schémas Zod Jolpica | `src/lib/jolpica/schemas.ts` |
| Normalisation calendrier/résultats/standings | `src/lib/jolpica/normalize.ts` |
| Client OpenF1 historique (throttle 2,2 s, retries) | `src/lib/openf1/client.ts` |
| Résolution `session_key` par proximité de date (±12 h) | `src/lib/openf1/history.ts` |
| Photos pilotes OpenF1 | `src/lib/openf1/drivers.ts` |
| Insights circuit (vainqueurs + taux SC) | `src/lib/insights-service.ts`, `src/lib/insights.ts`, `src/lib/jobs/insights.ts` |
| Résultats officiels stockés | table `session_results` (`payload_json`) |
| Vue week-end | `src/lib/weekend.ts`, `src/lib/weekend-types.ts` |
| Page GP | `src/app/(app)/gp/page.tsx` |
| Live | `src/lib/live/*`, `src/components/leagues/live-leaderboard.tsx` |
| Fiche pilote existante | `src/components/calendar/driver-cards.tsx` + `GET /api/drivers/[externalId]/seasons` |
| Worker + verrous consultatifs | `src/worker/index.ts`, `src/lib/jobs/*` |
| Migrations | `drizzle/000*.sql`, `npm run db:generate`, `npm run db:migrate` |

**Ne réimplémente pas** : le scoring, les cotes, les pronostics, les ligues,
le calcul des rangs, le SSE, la connexion Jolpica/OpenF1, la résolution du
`session_key`, les headshots.

**Contraintes de données à connaître** :

- Jolpica : `limit` max **100**, pagination `offset`, **4 req/s / 500 req/h**.
- OpenF1 historique : **3 req/s / 30 req/min**, gratuit depuis 2023.
- OpenF1 live : **payant** (9,90 €/mois). Le projet a choisi le **mode rejeu**
  (`LIVE_REPLAY_FIXTURE`) : le live réel doit rester désactivé par défaut.
- OpenF1 n'a ni fuseau IANA ni couleurs d'écurie : ne pas les inventer.
- `session_result` et `starting_grid` arrivent quelques minutes après la
  publication officielle : prévoir un nouvel essai, pas une erreur fatale.
- Les données météo/pneus/arrêts n'existent **qu'après** une séance : avant la
  course, on agrège les **3 dernières éditions du même circuit**.

---

## 2. Décisions d'architecture — impératives

1. **Historical-first.** Toute la valeur doit fonctionner sans abonnement live.
   Le live réel est un bonus derrière un flag.
2. **Cache en base, pas en mémoire.** Le worker écrit, l'app lit. Les pages ne
   doivent **jamais** appeler OpenF1/Jolpica dans le chemin de rendu : cela
   casserait les quotas et la latence. Exception tolérée : la route existante
   `GET /api/drivers/[externalId]/seasons` qui a déjà son cache et son rate
   limit — on l'étend, on ne la duplique pas.
3. **Blocs idempotents.** Une table `session_data_blocks` stocke chaque bloc
   normalisé (`WEATHER`, `STINTS`, `PIT`, `LAPS`, `GRID`, `RACE_CONTROL`,
   `INTERVALS`, `OVERTAKES`, `LOCATION`, `CHAMPIONSHIP`) avec `fetched_at_utc`
   et `status`. Upsert par `(session_id, block)`.
4. **Dégradation gracieuse.** Si un bloc manque ou échoue, l'UI masque le
   module concerné (ou affiche « n/d »). Aucune page ne doit lever d'erreur à
   cause d'OpenF1. Log préfixé `[race-intel]`.
5. **Flags.** `OPENF1_HISTORY_ENABLED` (défaut `1`) et
   `OPENF1_LIVE_ENABLED` (défaut `0`). Le second n'autorise que les appels
   live ; sans lui, seuls les blocs historiques/replay sont lus.
6. **Aucune nouvelle dépendance npm.** Utiliser Zod, Drizzle, lucide-react et
   les primitives existantes.
7. **UI.** Tokens Tailwind existants uniquement (`bgMain`, `surface`,
   `surfaceAlt`, `borderSubtle`, `racingRed`, `racingRedLight`, `telemetry`,
   `textMain`, `textMuted`), Inter + JetBrains Mono, cibles tactiles 44 px,
   français, `prefers-reduced-motion` respecté.
8. **Sécurité.** Aucun secret OpenF1 côté client. Pas de PII dans les logs.
   Toute nouvelle route API : cookie de session + rate limit Drizzle + cache
   privé.

---

## 3. Matrice de priorité

| Module | Source | Endpoint | Effort | Impact | Lot |
|---|---|---|---|---|---|
| Météo course (briefing) | OpenF1 | `/weather` | S | Moyen | 2 |
| Relais / pneus | OpenF1 | `/stints` | S | **Fort** | 2 |
| Arrêts aux stands | OpenF1 + Jolpica | `/pit`, `/pitstops` | S | Moyen | 2 |
| Meilleur tour | Jolpica | `/{season}/{round}/laps` | M | **Fort** | 1 |
| Grille → arrivée | OpenF1 | `/starting_grid` | S | Moyen | 2 |
| Dépassements | OpenF1 | `/overtakes` | S | Moyen | 2 |
| Écarts live | OpenF1 | `/intervals` | M | **Fort** | 5 |
| Mini-carte live | OpenF1 | `/location` | L | Fort | 5 |
| Classement course live | OpenF1 | `/championship_*` | S | Moyen | 5 |
| Forme + stats pilote | **DB existante** (`session_results`) | — | S | Moyen | 6 |
| Télémétrie brute | OpenF1 | `/car_data` | — | Faible pour le jeu | **non** |
| Team radio | OpenF1 | `/team_radio` | — | Faible (2026) | **non** |
| Prévision météo | nouveau fournisseur | — | — | Moyen | **non** |
| MQTT / WebSocket | OpenF1 | — | — | — | **non** |

---

## 4. Modèle de données

### 4.1 Nouvelle table

Ajouter dans `src/lib/db/schema.ts` puis générer une migration
(`npm run db:generate`, fichier `drizzle/0013_*.sql` — ajuster le numéro réel) :

```sql
CREATE TABLE session_data_blocks (
  session_id      uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  block           text NOT NULL,
  payload_json    jsonb NOT NULL,
  source          text NOT NULL,          -- 'JOLPICA' | 'OPENF1' | 'DERIVED'
  status          text NOT NULL DEFAULT 'OK', -- 'OK' | 'PARTIAL' | 'FAILED'
  fetched_at_utc  timestamptz NOT NULL DEFAULT now(),
  updated_at_utc  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, block),
  CHECK (block IN ('WEATHER','STINTS','PIT','LAPS','GRID',
                   'RACE_CONTROL','INTERVALS','OVERTAKES','LOCATION','CHAMPIONSHIP')),
  CHECK (source IN ('JOLPICA','OPENF1','DERIVED')),
  CHECK (status IN ('OK','PARTIAL','FAILED'))
);
CREATE INDEX session_data_blocks_block_idx ON session_data_blocks (block, updated_at_utc);
```

Ajouter aussi un index sur `fetched_at_utc` pour le job de rafraîchissement.

### 4.2 Étendre `circuit_insights`

Ajouter une colonne `briefing_json jsonb` (nullable) à `circuit_insights`.
Forme normalisée :

```ts
type CircuitBriefing = {
  editions: number;
  weather: {
    airTempC: number | null;
    trackTempC: number | null;
    rainfallPct: number | null;
    windKph: number | null;
  } | null;
  tyres: { compound: "SOFT" | "MEDIUM" | "HARD" | "INTER" | "WET"; avgLaps: number; sharePct: number }[];
  overtakesPerRace: number | null;
  pitStopsPerDriver: number | null;
  sampleRaces: number;
  updatedAtUtc: string;
};
```

`last_3_winners_json`, `safety_car_rate_pct` et `known_grid_penalties_json`
restent inchangés.

---

## 5. Modules serveur à créer

```
src/lib/race-intelligence/
  types.ts          // types normalisés + view models
  schemas.ts        // Zod des réponses OpenF1/Jolpica utiles
  jolpica-blocks.ts // laps + pitstops, avec pagination
  openf1-blocks.ts  // weather, stints, pit, grid, race_control, live
  aggregate.ts      // fonctions PURES de synthèse
  service.ts        // lecture/écriture session_data_blocks + assemblage des vues
src/lib/jobs/
  enrichment.ts     // job de remplissage des blocs de séance
src/app/api/drivers/[externalId]/seasons/route.ts  // à étendre (forme + circuit)
src/components/race-intelligence/*.tsx
scripts/enrich.ts   // backfill CLI
tests/race-intel-*.test.ts
```

### 5.1 Signatures attendues

```ts
// jolpica-blocks.ts
fetchSessionLaps(season: number, round: number): Promise<LapRow[]>; // pagination 100
fetchSessionPitStops(season: number, round: number): Promise<PitStopRow[]>;

// openf1-blocks.ts
resolveSessionKey(input: { year: number; startsAtUtc: Date; knownKey?: number | null }): Promise<number | null>;
fetchWeather(sessionKey: number): Promise<WeatherSample[]>;
fetchStints(sessionKey: number): Promise<StintRow[]>;
fetchPit(sessionKey: number): Promise<PitRow[]>;
fetchStartingGrid(sessionKey: number): Promise<GridRow[]>;
fetchRaceControl(sessionKey: number): Promise<RaceControlRow[]>;
fetchIntervals(sessionKey: number): Promise<IntervalRow[]>;   // replay/live seulement
fetchOvertakes(sessionKey: number): Promise<OvertakeRow[]>;   // replay/live seulement
fetchLocation(sessionKey: number): Promise<LocationRow[]>;    // replay/live seulement

// aggregate.ts — PUR, sans I/O, testable
summarizeWeather(samples): WeatherSummary | null;
summarizeStints(rows): DriverStintSummary[];
summarizePitStops(rows, drivers): PitSummary;
computeFastestLap(laps, drivers): FastestLap | null;
computeGridDelta(grid, classification): GridDelta[];
countRaceControl(rows): { safetyCars: number; vsc: number; redFlags: number };
buildCircuitBriefing(input): CircuitBriefing;
buildSessionAnalysis(input): SessionAnalysisView;

// service.ts
getCircuitBriefing(circuitKey: string): Promise<CircuitBriefing | null>;
getSessionAnalysis(sessionId: string): Promise<SessionAnalysisView | null>;
upsertBlock(sessionId, block, payload, source, status): Promise<void>;
```

### 5.2 Détail des sources

**Jolpica — meilleur tour**
`GET /{season}/{round}/laps.json?limit=100&offset=N` jusqu'à
`MRData.total`. Une course ≈ 1 200 lignes → ~12 appels espacés d'1 s.
Ne pas lancer ce backfill dans une requête HTTP.

**OpenF1 — résolution de séance**
Réutiliser `pickClosestRaceSession` (`src/lib/openf1/history.ts`) avec
`startsAtUtc` et une tolérance de 12 h. Si `sessions.openf1_session_key`
existe, le préférer. Ne jamais matcher par nom de circuit.

**OpenF1 — blocs**
- `/weather?session_key=` → températures, pluie, vent, humidité.
- `/stints?session_key=` → relais, composés, âge des pneus.
- `/pit?session_key=` → `lane_duration`, `stop_duration`, `lap_number`.
- `/starting_grid?session_key=` → position de grille + temps de qualif.
- `/race_control?session_key=` → `SafetyCar`, `Flag`, messages VSC/rouge.
- `/intervals`, `/overtakes`, `/location`, `/championship_drivers` :
  uniquement en mode replay ou `OPENF1_LIVE_ENABLED=1`.

**Fiche pilote — zéro appel réseau**
Dériver la forme récente (5 dernières courses) et les stats « à ce circuit »
depuis `session_results.payload_json` joint à `sessions` et `grands_prix`.
Étendre la réponse de `GET /api/drivers/[externalId]/seasons` avec :

```ts
{
  seasons: DriverSeasonRow[],   // existant
  partial?: boolean,            // existant
  form: { round: number; circuitId: string; position: number | null; points: number; status: string }[],
  circuit: { circuitId: string; starts: number; wins: number; podiums: number; bestFinish: number | null } | null
}
```

Conserver le rate limit 30/min et `Cache-Control: private, max-age=300`.

---

## 6. Lots d'implémentation

### Lot 0 — Socle (≈ 0,5 j)

1. Migration + schéma Drizzle (`session_data_blocks`, `circuit_insights.briefing_json`).
2. `types.ts`, `schemas.ts`, `aggregate.ts` (fonctions pures uniquement).
3. Flags dans `src/lib/flags.ts` + `.env.example` :
   `OPENF1_HISTORY_ENABLED=1`, `OPENF1_LIVE_ENABLED=0`.
4. `service.ts` : `upsertBlock`, `getSessionAnalysis`, `getCircuitBriefing`,
   avec `SELECT` unique et tolérance aux JSON invalides.
5. Tests unitaires des agrégateurs avec des fixtures inline.

**Critère :** migration appliquée, `npm run typecheck` et `npm run test` verts,
aucune page modifiée.

### Lot 1 — Jolpica : meilleur tour + arrêts (≈ 1 j)

1. `jolpica-blocks.ts` : `fetchSessionLaps` avec pagination complète
   (`limit=100`, `offset`, arrêt sur `offset >= total`), validation Zod.
2. `fetchSessionPitStops`.
3. `runSessionEnrichmentJob` (verrou consultatif `1008`) :
   - sélectionne les séances `PROVISIONAL`/`FINAL` sans blocs ou dont
     `fetched_at_utc` est trop ancien ;
   - traite **au plus 3 séances par exécution** ;
   - écrit `LAPS` et `PIT` en `JOLPICA` ;
   - si une séance est `FINAL` et complète, ne la retraite plus.
4. Script `scripts/enrich.ts` + `"db:enrich": "tsx scripts/enrich.ts"` dans
   `package.json` (options `--season`, `--round`, `--limit`, `--force`).

**Critère :** sur une course terminée, les blocs `LAPS`/`PIT` sont présents ;
un second passage ne crée pas de doublon ; le job est borné en appels.

### Lot 2 — OpenF1 historique (≈ 1 j)

1. Étendre `openf1-blocks.ts` : weather, stints, pit, grid, race_control.
2. Étendre `runCircuitInsightsJob` (`src/lib/jobs/insights.ts`) pour calculer
   `briefing_json` à partir des 3 dernières éditions du circuit :
   - vainqueurs déjà récupérés via `circuits/{id}/results/1.json` ;
   - résolution des `session_key` par année + date ;
   - agrégats météo/pneus/arrêts/dépassements ;
   - si OpenF1 échoue, conserver `briefing_json = null` et ne pas bloquer
     `last_3_winners_json` / `safety_car_rate_pct`.
3. Le job doit être idempotent et respecter l'espacement 2,2 s du client.
4. Ajouter un plafond : au plus **2 circuits par exécution** du job insights.

**Critère :** un circuit avec 3 éditions passées produit un briefing complet ;
un circuit sans données OpenF1 produit `null` sans erreur ; le taux de SC
existant reste inchangé.

### Lot 3 — UI Briefing course (≈ 1 j)

1. `src/components/race-intelligence/circuit-briefing.tsx` (Server Component).
2. `src/components/race-intelligence/weather-tiles.tsx`,
   `tyre-strategy-bars.tsx`.
3. Intégrer dans `src/app/(app)/gp/page.tsx` **après le hero**, sous forme de
   `<details>` replié par défaut (ou carte compacte si l'espace le permet).
4. Afficher : météo (3 tuiles), stratégie pneus (barres), chips Safety Car /
   dépassements / arrêts, 3 derniers vainqueurs, note de lecture.
5. Masquer entièrement le bloc si `briefing === null` et
   `lastWinners.length === 0`.
6. Étendre `WeekendView` / `weekend-types.ts` avec `briefing` (optionnel).

**Critère :** la page GP ne fait aucun appel réseau supplémentaire ; le bloc
apparaît pour une manche dont le circuit a de l'historique ; il disparaît
proprement sinon ; rendu mobile 390 px sans débordement.

### Lot 4 — UI Analyse après-course (≈ 1,5 j)

1. `session-analysis.tsx` avec onglets **Résultat / Stratégie / Télémétrie**
   (onglets en `<details>` ou état client léger ; éviter une lib).
2. `strategy-timeline.tsx` : barres de relais colorées, légende composés.
3. `pit-stops-table.tsx`, `fastest-lap-card.tsx`, `grid-delta.tsx`.
4. Intégrer dans `gp/page.tsx` après le bloc « Résultat officiel », replié.
5. Ne jamais dupliquer le classement officiel existant : l'analyse est un
   complément, pas un remplacement.
6. Télémétrie : si les secteurs ne sont pas disponibles, afficher un état vide
   explicite (« Données de télémétrie indisponibles pour cette séance »).

**Critère :** les données affichées proviennent uniquement de la base ; les
modules manquants sont masqués ; aucun calcul de score n'est modifié.

### Lot 5 — Live replay-safe (≈ 1,5 j)

1. Étendre `LiveDriverView` (`src/lib/live/view.ts`) avec des champs
   **optionnels** : `gapToLeader: string | null`, `interval: string | null`,
   `tyreCompound: "SOFT" | "MEDIUM" | "HARD" | "INTER" | "WET" | null`,
   `tyreAge: number | null`, `overtakes: number | null`.
2. Alimenter ces champs depuis le payload replay (`LIVE_REPLAY_FIXTURE`) et,
   si `OPENF1_LIVE_ENABLED=1`, depuis `/intervals`, `/stints`, `/overtakes`.
3. `interval-board.tsx` et `track-map.tsx` (SVG maison, pas de lib de carte).
4. Intégrer dans `live-leaderboard.tsx` sans casser le fallback polling/SSE.
5. Mini-carte : si `/location` absent, masquer la carte ; ne pas afficher de
   positions inventées.

**Critère :** en mode replay, les écarts/pneus/dépassements/carte s'affichent ;
en mode normal, l'écran actuel reste identique ; le SSE et le polling passent
tous les tests existants.

### Lot 6 — Fiche pilote (≈ 0,5 j)

1. Ajouter `form` et `circuit` à la réponse de
   `GET /api/drivers/[externalId]/seasons` (calcul DB, pas d'appel externe).
2. Étendre `DriverSheet` (`src/components/calendar/driver-cards.tsx`) :
   - forme récente (5 chips P1/P2/DNF) ;
   - stats au circuit (victoires, podiums, meilleur résultat) ;
   - conserver la carrière et l'historique par saison existants.
3. Aucune nouvelle route, aucun nouveau modal.

**Critère :** la fiche s'ouvre comme avant ; les nouveaux blocs sont présents
quand les données existent ; le rate limit et le cache restent en place.

### Lot 7 — Qualité et documentation (≈ 0,5 j)

1. Tests : agrégateurs, pagination Jolpica, idempotence du job, dégradation
   OpenF1, mapping replay.
2. `npm run typecheck && npm run test && npm run build`.
3. Documentation : `docs/data-sources.md` (endpoints utilisés, quotas,
   disponibilité, licences) et mise à jour du `README`.
4. Vérifier `docker compose build` si le worker change.

---

## 7. Maquettes — contrat visuel

Ouvrir `docs/mockups/race-intelligence.html`.

- **01 · Briefing course** → Lot 3. Météo, pneus, SC, vainqueurs, note.
- **02 · Analyse après-course** → Lot 4. Onglets, relais, arrêts, faits.
- **03 · Race Center** → Lot 5. Écarts, pneus, carte, événements, ligue.
- **04 · Fiche pilote** → Lot 6. Carrière, saison, forme, stats circuit.

Respecter la hiérarchie : hero compact, cartes `rounded-2xl`, eyebrows mono,
chiffres en JetBrains Mono, accents `telemetry` pour les données positives,
`rose`/`amber` pour les alertes. Ne pas ajouter de couleur hors tokens.

---

## 8. Contraintes techniques détaillées

### Réseau et quotas

- Un seul client OpenF1 par processus ; il throttle déjà à 2,2 s.
- Ne pas paralléliser les appels OpenF1 (`Promise.all` interdit sur ce client).
- Jolpica : 1 s entre appels, `limit=100`, pagination obligatoire sur `/laps`.
- Timeouts et retries : réutiliser les clients existants, ne pas réécrire.
- Un échec OpenF1 ne doit jamais faire échouer la synchro Jolpica ni le
  scoring (même philosophie que `resolveHistoricalSafetyCar`).

### Disponibilité des données

- Avant la course : seules les **éditions passées** sont disponibles.
- Après la course : `session_result`/`starting_grid` peuvent arriver avec
  quelques minutes de retard → le job réessaie au prochain passage.
- Une séance `FINAL` est considérée immuable ; ne pas la re-fetcher sauf
  `--force`.
- Une séance `PROVISIONAL` peut être re-fetchée jusqu'à 24 h après la course.
- Les données OpenF1 commencent en 2023 : ne pas chercher avant.

### Résilience

- `getSessionAnalysis` / `getCircuitBriefing` ne lèvent jamais : `try/catch`
  + log `[race-intel]` + retour `null`.
- Les JSON stockés sont validés par Zod à la lecture ; un payload invalide est
  traité comme absent.
- Les pages doivent rester identiques si `OPENF1_HISTORY_ENABLED=0`.

### Performance

- Pas de N+1 : charger les blocs d'une séance en une requête.
- Pas de fetch réseau dans un Server Component.
- Les agrégats sont calculés une fois au moment du job et stockés ; l'UI ne
  recalcule que des choses triviales (formatage, tri).

### Accessibilité

- `<details>/<summary>` pour les blocs repliables.
- `aria-label` sur les boutons icône, `aria-current` sur les onglets.
- Contraste ≥ 4.5:1 pour le texte ; ne pas coder une information uniquement
  par la couleur (ajouter le libellé S/M/H).
- Cibles 44 px, focus visible `telemetry`.

---

## 9. Tests attendus

Créer au minimum :

- `tests/race-intel-aggregate.test.ts` : météo, relais, arrêts, meilleur tour,
  grille → arrivée, briefing circuit.
- `tests/race-intel-pagination.test.ts` : `/laps` sur 3 pages, arrêt correct,
  total non multiple de 100.
- `tests/race-intel-degraded.test.ts` : OpenF1 en échec → `null`, pas d'erreur.
- `tests/race-intel-idempotent.test.ts` : deux upserts = un seul bloc.
- `tests/race-intel-replay.test.ts` : mapping des champs live optionnels.
- Étendre `tests/jolpica-client.test.ts` si la pagination touche le client.

Réutiliser les fixtures existantes quand c'est possible ; sinon, fixtures
inline courtes (3–5 lignes), pas de gros JSON.

---

## 10. Definition of Done

- [ ] `npm run typecheck` passe.
- [ ] `npm run test` passe (aucun test existant cassé).
- [ ] `npm run build` passe.
- [ ] Migration appliquée sur une base vide puis sur une base seedée.
- [ ] `npm run db:enrich -- --season 2026 --limit 1` fonctionne.
- [ ] Le briefing s'affiche sur au moins un circuit avec historique.
- [ ] L'analyse s'affiche sur une course terminée.
- [ ] Le mode replay affiche les nouveaux champs live.
- [ ] Sans clés OpenF1 live, l'app se comporte exactement comme avant.
- [ ] `docs/data-sources.md` et `.env.example` à jour.
- [ ] Aucune nouvelle dépendance npm.
- [ ] Aucun appel OpenF1 dans le rendu d'une page.

---

## 11. Ce qu'il ne faut pas faire

- Ne pas activer l'abonnement OpenF1 ni coder un client MQTT/WebSocket.
- Ne pas ajouter de prévision météo via un nouveau fournisseur.
- Ne pas ingérer `/car_data` (télémétrie brute) : volume énorme, valeur faible
  pour un jeu de pronostics.
- Ne pas ingérer `/team_radio` : couverture quasi nulle en 2026.
- Ne pas modifier le scoring, les cotes, les règles de verrouillage ou le rang.
- Ne pas remplacer le classement officiel existant par une estimation live.
- Ne pas afficher de données inventées quand la source manque : masquer ou
  afficher « n/d ».
- Ne pas mettre de secret OpenF1 dans le bundle client.
- Ne pas faire de fetch OpenF1/Jolpica dans une page ou une route API à fort
  trafic.

---

## 12. Ordre de commits suggéré

1. `feat(db): session data blocks + circuit briefing schema`
2. `feat(race-intel): pure aggregators and zod schemas`
3. `feat(jolpica): paginated lap times and pit stops`
4. `feat(openf1): historical weather, stints, pit, grid, race control`
5. `feat(worker): session enrichment job and backfill script`
6. `feat(worker): circuit briefing in insights job`
7. `feat(ui): circuit briefing on GP page`
8. `feat(ui): post-race analysis`
9. `feat(live): optional intervals, tyres and overtakes (replay-safe)`
10. `feat(driver): recent form and circuit stats`
11. `test(docs): race intelligence coverage and data sources`

---

## 13. Première action attendue

Avant de coder :

1. Lis `docs/mockups/race-intelligence.html`, `src/lib/openf1/history.ts`,
   `src/lib/jobs/insights.ts`, `src/lib/weekend.ts` et `src/app/(app)/gp/page.tsx`.
2. Vérifie l'état de la base et des migrations (`npm run db:migrate`).
3. Propose un plan de fichiers **court** (10 lignes max) et attaque le Lot 0.
4. Ne demande pas de validation pour chaque étape : avance lot par lot, mais
   arrête-toi si une contrainte produit est ambiguë.

**Rappel final :** l'objectif n'est pas d'ajouter des écrans, c'est d'ajouter
de la **lecture de course** utile au joueur, sans jamais casser la promesse
principale d'ApexGrid : des pronostics simples, des scores déterministes, et
aucune donnée affichée qui ne soit pas réelle.
