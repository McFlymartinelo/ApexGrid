# Notes Jolpica-F1 — Phase 1

> Appels réels effectués le **8 décembre 2026** depuis le poste de développement.
> Base : `https://api.jolpi.ca/ergast/f1/` — `User-Agent: ApexGrid/0.1`.
> Ce document fige les constats avant l'écriture du client (§2.6).

## 1. Endpoints testés

| Appel | Résultat | Usage prévu |
|---|---|---|
| `GET /2023/races.json` | `200` — 22 manches | Calendrier / séances |
| `GET /2026/races.json` | `200` — 23 manches | Saison de référence 2026 |
| `GET /2025/races.json` | `200` — 24 manches | Contrôle de format |
| `GET /2027/races.json` | `200` — **0 manche** | Saison non publiée |
| `GET /2023/drivers.json` | `200` — 22 pilotes | Pilotes de la saison |
| `GET /2023/driverStandings.json` | `200` | Cotes par défaut |
| `GET /2023/4/qualifying.json` | `200` | Résultat qualifications |
| `GET /2023/4/sprint.json` | `200` | Résultat sprint |
| `GET /2026/2/sprint.json` | `200` | Sprint récent |
| `GET /2023/4/results.json` | `200` | Résultat course |
| `GET /2023/18/results.json` | `200` | Cas DSQ + meilleur tour |
| `GET /2023/4/sprintShootout.json` | **`400`** | Endpoint inexistant |
| `GET /2026/2/sprintShootout.json` | **`400`** | Endpoint inexistant |

Réponse d'erreur du shootout :

```json
{"detail":"Bad Request: Endpoint does not support final filter."}
```

En-têtes observés sur un appel `200` :

```text
Cache-Control: max-age=600
last-modified: Tue, 08 Dec 2026 16:11:49 GMT
cf-cache-status: HIT
```

Aucun en-tête de quota (`X-RateLimit-*`) n'est exposé. Le débit annoncé par
Jolpica reste la référence : **burst ≈ 4 req/s, soutenu ≈ 500 req/h**.

## 2. Formats observés

### 2.1 Calendrier (`/2026/races.json`)

```jsonc
{
  "season": "2026",
  "round": "2",
  "raceName": "Chinese Grand Prix",
  "Circuit": {
    "circuitId": "shanghai",
    "circuitName": "Shanghai International Circuit",
    "Location": { "lat": "31.3389", "long": "121.22", "locality": "Shanghai", "country": "China" }
  },
  "date": "2026-03-15",
  "time": "07:00:00Z",
  "FirstPractice":   { "date": "2026-03-13", "time": "03:30:00Z" },
  "Qualifying":      { "date": "2026-03-14", "time": "07:00:00Z" },
  "Sprint":          { "date": "2026-03-14", "time": "03:00:00Z" },
  "SprintQualifying":{ "date": "2026-03-13", "time": "07:30:00Z" }
}
```

- Les dates/heures sont **en UTC** (`...Z`), avec une précision à la seconde.
- Les week-ends sprint exposent `Sprint` **et** une clé shootout dont le nom
  varie : `SprintShootout` en 2023, `SprintQualifying` en 2026.
- Le fuseau IANA de la piste n'est **pas** fourni (voir §3.1).

### 2.2 Résultats course (`/2023/18/results.json`)

```jsonc
{
  "position": "1",
  "points": "25",
  "Driver": {
    "driverId": "max_verstappen",
    "permanentNumber": "1",
    "code": "VER",
    "givenName": "Max",
    "familyName": "Verstappen",
    "nationality": "Dutch"
  },
  "Constructor": { "constructorId": "red_bull", "name": "Red Bull" },
  "grid": "1",
  "laps": "56",
  "status": "Finished",
  "Time": { "millis": "…", "time": "1:35:21.362" },
  "FastestLap": {
    "rank": "9",
    "lap": "52",
    "Time": { "time": "1:38.889" },
    "AverageSpeed": { "units": "kph", "speed": "…" }
  }
}
```

- `FastestLap.rank == "1"` identifie le meilleur tour officiel.
- `FastestLap` est présent même hors top 10 ; le rang 1 observé sur le GP des
  États-Unis 2023 appartient à un pilote classé `Finished` plus loin dans le
  classement. La règle métier « finisher requis, pas de condition top 10 »
  (§2.4) reste donc applicable telle quelle.

Statuts observés sur les courses analysées :

| Statut brut | Catégorie §2.4 |
|---|---|
| `Finished` | Finisher |
| `Lapped` | Finisher |
| `+1 Lap`, `+2 Laps` (format historique Ergast) | Finisher |
| `Disqualified` | DSQ |
| `Did not start` | DNS |
| `Retired`, `Accident`, `Collision damage`, autres | DNF |

Un statut inconnu sera journalisé puis traité comme `DNF` (§2.4).

### 2.3 Sprint (`/2023/4/sprint.json`)

```jsonc
{
  "SprintResults": [{
    "position": "1",
    "points": "8",
    "Driver": { "driverId": "perez", "code": "PER" },
    "Constructor": { "constructorId": "red_bull", "name": "Red Bull" },
    "status": "Finished",
    "FastestLap": { "lap": "11", "Time": { "time": "1:43.616" } }
  }]
}
```

- Statuts rencontrés : `Finished`, `Retired`, `Collision damage`, `Accident`.
- `FastestLap` n'a **pas** de `rank` en sprint. Sans incidence : le meilleur
  tour n'est pas un pari sprint (§2.2).

### 2.4 Qualifications (`/2023/4/qualifying.json`)

```jsonc
{
  "QualifyingResults": [{
    "position": "1",
    "Driver": { "driverId": "leclerc", "code": "LEC" },
    "Constructor": { "constructorId": "ferrari", "name": "Ferrari" },
    "Q1": "1:41.269", "Q2": "1:41.037", "Q3": "1:40.203"
  }]
}
```

P1 = `position == "1"`, P2/P3 de la même manière. La pole de la course et le
P1 des qualifications sont donc la même donnée.

### 2.5 Classement pilotes (`/2023/driverStandings.json`)

```jsonc
{
  "position": "1",
  "points": "575",
  "wins": "19",
  "Driver": { "driverId": "max_verstappen", "code": "VER", "permanentNumber": "3" },
  "Constructors": [{ "constructorId": "red_bull", "name": "Red Bull" }]
}
```

Suffisant pour `generateDefaultOdds(standings)` (Phase 2) : rang, points,
victoires.

### 2.6 Historique constructeurs

```jsonc
// GET /constructors/ferrari/seasons.json
{ "SeasonTable": { "constructorId": "ferrari", "Seasons": [{ "season": "1950" }, …] } }

// GET /2026/constructors/audi/constructorStandings.json
{ "StandingsLists": [{
    "season": "2026", "round": "23",
    "ConstructorStandings": [{
      "position": "8", "points": "29", "wins": "0",
      "Constructor": { "constructorId": "audi", "name": "Audi" }
    }]
}] }
```

- Une écurie renommée conserve **un `constructorId` par identité** (Toro Rosso,
  AlphaTauri puis RB). L'historique est reconstitué par filiation côté
  application, avec une année de départ par identité pour écarter les entrées
  homonymes (Alfa Romeo 1950 par exemple).
- Le nom renvoyé dans `Constructor.name` est celui de la saison (« RB F1 Team »
  en 2024) : la table d'historique l'affiche tel quel.
- Comme un championnat constructeurs n'existe que depuis **1958**, les saisons
  antérieures sont ignorées.
- Coût d'un premier chargement : un appel `seasons.json` par identité + un
  classement par saison manquante. Les requêtes sont lancées en parallèle avec
  **300 ms entre deux départs** (~3,3 req/s, sous la limite de 4 req/s) ; tout
  est ensuite servi par `constructor_season_stats`.

### 2.7 Fiche saison

La fiche saison ouverte depuis l'historique combine deux appels :

```text
GET /{season}/driverStandings.json
GET /{season}/constructorStandings.json
```

- Certaines saisons historiques contiennent des pilotes **non classés**
  (`positionText: "-"`, sans champ `position`), par exemple les remplaçants
  ponctuels. Le schéma dédié (`seasonDriverStandingsResponseSchema`) rend
  `position` optionnel et la fiche ignore ces lignes.
- `round` du dernier classement sert de nombre de manches ; le champion est la
  ligne `position == 1`. Pour une saison encore en cours, l'interface parle de
  « leader » plutôt que de champion.
- Les deux réponses sont mises en cache par le client Jolpica (10 min) puis par
  le navigateur (24 h pour une saison terminée, 5 min pour la saison en cours).
- Les carrières pilotes (`driver_season_stats`) utilisent la même
  parallélisation à 300 ms que les constructeurs depuis l'ajout des fiches
  saison, pour qu'une carrière longue reste ouvrable en quelques secondes.
- **Antériorité** : les classements pilotes existent depuis 1950 et les
  constructeurs depuis 1958 (création du championnat). Les entrées non classées
  (`positionText: "-"`) sont ignorées, y compris côté constructeurs
  (`seasonConstructorStandingsResponseSchema`), sinon les saisons anciennes
  comme 1958 échouaient au parsing.
- **Images** : F1 media fournit les portraits du plateau actuel et les logos
  blancs des écuries récentes. Les pilotes retraités passent par l'API
  `pageimages` de Wikipédia, et les logos libres d'écuries disparues (Renault,
  Brawn GP, BMW Sauber, Alfa Romeo, Racing Point) viennent de Wikimedia
  Commons, affichés sur une tuile claire. Les logos non libres (Toro Rosso,
  Force India, Lotus…) conservent le monogramme.

## 3. Écarts et décisions

### 3.1 Pas de fuseau IANA par circuit

Jolpica ne fournit que des instants UTC et un pays. Or `grands_prix.timezone`
est requis (§3). **Décision** : table de correspondance statique
`circuitId → IANA`, avec repli `country → fuseau représentatif`. Elle sera
ajoutée avec le client de synchronisation (Phase 6) ; le seed la simule déjà.
Aucune conversion côté base : tout est UTC, la conversion est faite à
l'affichage.

### 3.2 Pas de fin de séance

Les séances n'ont qu'une heure de **début**. `sessions.ends_at_utc` est donc
estimé : qualifications 60 min, sprint 60 min, course 120 min. Ces durées
servent au worker de résultats et au passage `PROVISIONAL`/`FINAL`; elles
pourront être ajustées par l'admin (Phase 6).

### 3.3 Résultat du shootout indisponible

`/sprintShootout.json` renvoie `400`. La pole sprint est donc saisie via
l'écran admin, comme prévu par le §2.2. De plus, la clé du calendrier change
selon les saisons (`SprintShootout` / `SprintQualifying`) : le parseur doit
accepter les deux pour récupérer l'heure de verrouillage du sprint.

### 3.4 Couleurs et noms d'écuries absents

Le payload expose `constructorId` et un nom court (`"Red Bull"`, `"Ferrari"`).
Il n'y a ni couleur ni nom complet. **Décision** : mapping statique
`constructorId → { teamName, teamColorHex }` appliqué à la synchronisation,
stocké dans `drivers.team_name` / `drivers.team_color_hex`.

### 3.5 Pilotes sans `code` ou `permanentNumber`

Les champs sont optionnels pour certains pilotes de réserve ou entrées
tardives. `drivers.code` étant `NOT NULL` et long de 3 caractères, le client
dérivera un code à partir du nom (`familyName` en majuscules, 3 lettres) et
journalisera l'approximation. `number` reste nullable.

### 3.6 Délai de publication

Impossible à mesurer rétroactivement sur des saisons passées. Deux constats :

- le CDN de Jolpica sert les réponses avec `Cache-Control: max-age=600` :
  une donnée publiée peut rester invisible **jusqu'à 10 minutes** ;
- les résultats sont publiés par vagues juste après la séance, et le hash
  peut encore changer (pénalités, reclassements).

Le worker (toutes les 15 min) et la règle de stabilité du hash sur 24 h
(§2.5) couvrent ces deux effets. Aucun `FINAL` ne sera déclenché sur un
résultat non stable.

### 3.7 Saison future vide

Au 8 décembre 2026, `/2027/races.json` renvoie `0` manche. Le bootstrap de
saison ne doit donc jamais désactiver la saison courante sur une réponse
vide : il attend un calendrier non vide et garde `SEASON_YEAR` actif.

### 3.8 Pagination

`MRData.limit` vaut `30` par défaut, très au-dessus de nos volumes
(24 manches, 20 pilotes, 20 résultats) — sauf la table des pilotes d'une
saison, qui inclut les pilotes d'essais et peut dépasser 30 (37 en 2026). Le
client force donc `limit=100` sur chaque appel, sans écraser un `limit`
explicitement fourni par l'appelant. Si un volume venait à dépasser 100, il
faudrait paginer via `limit`/`offset`.

## 4. Plan du client (Phase 6)

- Client **serveur uniquement**, aucun appel Jolpica depuis le navigateur.
- `User-Agent` générique : `ApexGrid/<version>` (aucune donnée personnelle).
- Cache mémoire + `Cache-Control` aligné sur les 10 minutes du CDN.
- Timeout, retry avec backoff exponentiel (3 essais), respect du débit.
- Validation Zod du sous-ensemble normalisé avant écriture.
- Upserts idempotents par `external_id` (§2.6), jamais de doublon.
- Journalisation des statuts inconnus et des champs manquants, sans PII.

## 5. Commandes de vérification

```bash
curl -sA "ApexGrid/0.1" https://api.jolpi.ca/ergast/f1/2026/races.json
curl -sA "ApexGrid/0.1" https://api.jolpi.ca/ergast/f1/2023/18/results.json
curl -sA "ApexGrid/0.1" https://api.jolpi.ca/ergast/f1/2026/2/sprint.json
```
