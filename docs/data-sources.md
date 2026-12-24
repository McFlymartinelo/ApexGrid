# Sources de données — Race Intelligence (V3)

> Implémentation : `src/lib/race-intelligence/`, `src/lib/jobs/enrichment.ts`,
> `src/lib/jobs/briefing.ts`. Maquette : `docs/mockups/race-intelligence.html`.

## Principe

ApexGrid sépare strictement deux usages :

| Usage | Source | Coût | Où |
|---|---|---|---|
| Résultats, calendrier, classements | Jolpica (Ergast) | Gratuit | `src/lib/jolpica` |
| Météo, relais, arrêts, grille, drapeaux, dépassements | OpenF1 historique | Gratuit (2023+) | `src/lib/openf1`, `src/lib/race-intelligence` |
| Direct réel (positions, écarts, pneus, tours) | Chronométrage officiel F1 | Gratuit, sans compte | `src/lib/live/f1`, désactivé par défaut |

Le direct réel n'est **pas** utilisé. Le pipeline de rejeu
(`LIVE_REPLAY_FIXTURE`) alimente les mêmes composants en développement.

## Stockage

`session_data_blocks` conserve un bloc normalisé par `(session_id, block)` :

`WEATHER`, `STINTS`, `PIT`, `LAPS`, `GRID`, `RACE_CONTROL`, `OVERTAKES`,
`INTERVALS`, `LOCATION`, `CHAMPIONSHIP`.

Chaque ligne porte `source` (`JOLPICA` / `OPENF1` / `DERIVED`), `status`
(`OK` / `PARTIAL` / `FAILED`) et `fetched_at_utc`. Le worker écrit, l'app lit :
aucun appel OpenF1/Jolpica n'est fait dans une page.

`circuit_insights.briefing_json` stocke l'agrégat des 3 dernières éditions
d'un circuit (météo, pneus, dépassements, arrêts).

## Endpoints utilisés

### Jolpica

| Endpoint | Bloc | Remarque |
|---|---|---|
| `/{season}/{round}/laps.json` | `LAPS` | Pagination par lignes de timing (100 max), fusion par `(driverId, lap)`. La table peut s'appeler `LapTable` **ou** `RaceTable`. |
| `/{season}/{round}/pitstops.json` | `PIT` (fallback) | `PitStopTable` ou `RaceTable`. |
| `circuits/{id}/results/1.json` | Briefing | 3 derniers vainqueurs + dates. |

### Direct F1 (`livetiming.formula1.com`)

- Une connexion WebSocket (SignalR Core, JSON) par séance, ouverte par le
  worker : jamais par le navigateur. Aucun identifiant n'est envoyé.
- Le flux envoie un état complet, puis des mises à jour partielles fusionnées
  dans `src/lib/live/f1/state.ts`. Publication toutes les 5 s.
- `SessionInfo.Key` est identique au `session_key` d'OpenF1.
- Les pilotes sont reconnus par leur code (`NOR`), pas par leur numéro.
- Certains abandons ne portent que `Stopped`, sans `Retired`.
- `Position.z` et `CarData.z` (carte, télémétrie) sont absents sans compte.
- Flux **non documenté** : il peut changer ou fermer sans préavis. Dans ce cas
  la séance suit son cours habituel et Jolpica donne le résultat.
- Vérifié le 24 décembre 2026 sur l'état final du GP d'Abou Dabi ; **reste à
  valider pendant une vraie séance**. Conditions d'utilisation de la F1 non
  vérifiées : à lire avant toute ouverture au public.

### OpenF1

| Endpoint | Bloc | Remarque |
|---|---|---|
| `/sessions?year=` | résolution | `session_key` par proximité de `date_start` (±12 h). |
| `/weather?session_key=` | `WEATHER` | Vent en m/s converti en km/h. |
| `/stints?session_key=` | `STINTS` | Composés SOFT/MEDIUM/HARD/INTER/WET. |
| `/pit?session_key=` | `PIT` | `stop_duration` prioritaire sur `lane_duration`. |
| `/starting_grid?session_key=` | `GRID` | Peut renvoyer 404 : repli sur les qualifications Jolpica. |
| `/race_control?session_key=` | `RACE_CONTROL` | SC réel vs VSC vs drapeau rouge. |
| `/overtakes?session_key=` | `OVERTAKES` | Comptage indicatif (inclut les changements aux stands). |
| `/intervals`, `/location`, `/championship_*` | live/replay | Non utilisés : le direct passe par le flux F1. |

## Quotas et bonnes pratiques

- OpenF1 historique : **3 req/s, 30 req/min**. Le client espace à 2,2 s et
  n'est jamais parallélisé.
- Jolpica : **4 req/s, 500 req/h**. Le client espace à 1 s, `limit=100`.
- Un backfill de course ≈ 12 appels Jolpica + 1 appel de résolution + 6 appels
  OpenF1.
- Le job d'enrichissement traite **3 séances maximum** par passage.
- Une séance `FINAL` n'est plus retraitée dès que `LAPS`, `STINTS` et `PIT`
  existent ; `--force` permet de rejouer.
- Un échec OpenF1 ne bloque jamais Jolpica, le scoring ou l'affichage.

## Commandes

```bash
# Backfill d'une manche
npm run db:enrich -- --season 2026 --round 23 --limit 1

# Rejouer même les blocs déjà présents
npm run db:enrich -- --season 2026 --round 23 --limit 1 --force

# Recalculer le briefing du prochain circuit
npm run db:enrich -- --briefing

# Démo live en rejeu (aucun appel OpenF1 live)
npm run demo:live-replay
npm run demo:live-replay -- --cleanup
```

## Variables

| Variable | Défaut | Effet |
|---|---|---|
| `OPENF1_HISTORY_ENABLED` | `1` | `0` désactive tous les appels OpenF1 (les blocs restent masqués). |
| `F1_LIVE_ENABLED` | `0` | `1` = le worker suit la course ou le sprint en cours ; le rejeu fonctionne sans. |

## Limites connues

- Le direct réel ne donne pas la position des voitures : la carte n'apparaît
  qu'en rejeu.
- Le statut « en direct » s'arrête 10 min après la fin prévue de la séance (2 h
  pour une course), même si une course interrompue dure plus longtemps.
- `starting_grid` est absent pour certaines séances : repli sur les
  qualifications Jolpica (les pénalités de grille ne sont pas appliquées).
- `overtakes` compte aussi les changements de position aux stands.
- Les données OpenF1 commencent en 2023.
- Licence OpenF1 : CC BY-NC-SA 4.0, usage non commercial.
