# Notes OpenF1 — Lots A et C0

> Vérifications effectuées le **10 décembre 2026** depuis le poste de
> développement, sur la documentation officielle `openf1.org` et l'API réelle.
> **C0 est terminé.** Le direct OpenF1 est **payant** : la décision du
> commanditaire est requise avant toute ligne de code C1.

## 1. Accès et limites (documentation officielle)

| Offre | Prix | Accès | Limites |
|---|---|---|---|
| Historique | Gratuit, sans compte | JSON/CSV, saisons depuis 2023 | **3 req/s** et **30 req/min** |
| Sponsorisé (direct) | **9,90 €/mois** (Stripe) | REST, MQTT, WebSocket en direct | **6 req/s**, **60 req/min**, 10 connexions MQTT/WS |

- Les données sont « live » de **30 min avant** à **30 min après** une séance ;
  hors de cette fenêtre elles sont historiques et gratuites.
- Aucune clé n'est nécessaire pour l'historique.
- Le direct utilise un **OAuth2 Bearer token** (voir §5.2).
- `User-Agent` générique : `ApexGrid/0.1` (aucune donnée personnelle).
- OpenF1 n'est pas un projet officiel F1. Licence **CC BY-NC-SA 4.0**, usage
  éducatif / personnel / **non commercial**. Pour un autre usage, contacter
  OpenF1.

## 2. Endpoints testés en historique

Course de référence : **GP de Grande-Bretagne 2025**, `session_key=9947`.

| Appel | Constat | Usage prévu |
|---|---|---|
| `GET /sessions?year=2025` | `200` | résoudre le `session_key` |
| `GET /race_control?session_key=9947` | 158 messages | Safety Car / abandons |
| `GET /position?session_key=9947&position<=3` | 26 lignes | ordre du direct |
| `GET /laps?session_key=9947&driver_number=4` | 52 tours | meilleur tour |
| `GET /session_result?session_key=9947&position<=3` | 3 lignes (`dnf`, `dns`, `dsq`, `points`) | résultat de secours |
| `GET /drivers?session_key=9947` | 20 pilotes (`driver_number`, `name_acronym`, `team_colour`) | mapping pilotes |
| `GET /intervals?session_key=9947&interval<0.005` | 61 lignes | intervalles |
| `GET /stints?session_key=9947&driver_number=4` | 3 relais | pneus / relais |

Autres courses vérifiées :

| Course | `session_key` | Messages | Safety Car réelle |
|---|---|---|---|
| GP de Grande-Bretagne 2025 (`2025-07-06T14:00Z`) | `9947` | 158 | **oui** |
| GP d'Abou Dabi 2026 (`2026-12-06T13:00Z`) | `11436` | 163 | **non** |

Le `session_key` est résolu par **proximité de `date_start`** avec l'heure
officielle Jolpica (tolérance 12 h), pas par le nom du circuit : OpenF1 utilise
des noms courts (`Spa-Francorchamps`) différents des `circuitId` Jolpica
(`spa`).

> **Limite observée** : un burst de 3 requêtes PowerShell a déclenché un
> `429 Too Many Requests` avant la fin de la minute. Le client historique
> espace ses appels de **2,2 s** (≈ 27/min) ; c'est le bon ordre de grandeur.

## 3. Safety Car et VSC

- Catégorie OpenF1 : `SafetyCar`.
- Messages réels : `SAFETY CAR DEPLOYED`, `SAFETY CAR IN THIS LAP`.
- Messages à ignorer : tout message contenant `VIRTUAL` ou `VSC`
  (`VIRTUAL SAFETY CAR DEPLOYED`, `VSC ENDING`).
- Un seul message réel suffit à marquer `safetyCarDeployed = true`.

## 4. Implémentation A3 (historique)

- `src/lib/openf1/client.ts` : timeout 10 s, **4 tentatives**, backoff
  exponentiel avec jitter, `Retry-After` respecté, espacement minimum de
  **2,2 s** (marge sous les 30 req/min).
- `src/lib/openf1/history.ts` : cache mémoire des séances d'une année (30 min)
  pour ne payer qu'un `/sessions` par saison, puis un `/race_control` par
  course.
- `src/lib/openf1/drivers.ts` : photos officielles (`headshot_url`) via la
  **première et la dernière course** de la saison (deux `/drivers`), pour
  couvrir les transferts en cours d'année. Best-effort : une panne OpenF1
  n'empêche jamais la synchro Jolpica, et l'absence de photo ne remplace pas
  une URL déjà stockée (`drivers.headshot_url`).
- `src/lib/headshots.ts` : l'URL OpenF1 sert de repli. On privilégie le portrait
  officiel F1 (`common/f1/{year}/{team}/{slug}/…front.webp`) recadré sur le
  visage par Cloudinary (`c_thumb,w_200,h_200,g_face`). Les silhouettes
  génériques (~700 octets) sont écartées au profit des initiales.
- `src/lib/team-media.ts` : slugs d'écuries et logos constructeurs officiels
  (`…logowhite.webp`) pour le classement constructeurs.
- En cas d'échec, le pari reste **en attente** (`events = null`) et l'admin
  peut saisir la valeur (`source: "MANUAL"`). Le worker préserve cette valeur.
- Une valeur déjà résolue (`OPENF1` ou `MANUAL`) n'est jamais re-fetchée.

## 5. C0 — vérification du temps réel

### 5.1 Tarif et conditions

- Le direct est inclus dans l'offre **Sponsor à 9,90 €/mois**, via Stripe.
- Sans abonnement, l'API ne donne accès qu'à l'historique gratuit.
- Les données live arrivent environ **3 secondes** après l'événement réel.
- La fenêtre live est `[début séance − 30 min, fin séance + 30 min]`.
- Licence et usage : **non commercial**, pas d'affiliation F1. Le projet
  Apex Grid (ligue privée entre amis) entre dans ce cadre, mais un déploiement
  public/monétisé nécessiterait un accord séparé.

### 5.2 Authentification

1. `POST https://api.openf1.org/token` avec
   `Content-Type: application/x-www-form-urlencoded` et
   `username=...&password=...`.
2. Réponse : `{ access_token, expires_in: "3600", token_type: "bearer" }`.
3. Chaque requête REST live doit porter
   `Authorization: Bearer <access_token>`.
4. Le token **expire au bout d'une heure** : il faut le renouveler et gérer un
   `401` proprement.
5. **MQTT / WebSocket** (recommandé par OpenF1 pour le direct) :
   - MQTT TLS : `mqtt.openf1.org:8883`
   - MQTT over WebSocket : `wss://mqtt.openf1.org:8084/mqtt`
   - le token sert de **mot de passe**, l'utilisateur est l'e-mail / un nom
     non vide ;
   - les topics reprennent les chemins REST (`v1/position`, `v1/laps`, …) ;
   - les messages ajoutent `_id` (ordre) et `_key` (mise à jour d'un objet).
6. **Sécurité** : l'échange username/password et le token doivent rester
   **côté serveur** (worker), jamais dans le navigateur. C'est compatible avec
   l'architecture actuelle (worker séparé).

### 5.3 Conséquences techniques pour C1–C4

- Ajouter `OPENF1_USERNAME` / `OPENF1_PASSWORD` (ou un token) en variables
  d'environnement serveur ; ne jamais les exposer.
- Mettre le token en cache mémoire avec expiration, renouveler sur `401`.
- Le plan C2 prévoit du **polling REST toutes les 15 s** ; OpenF1 recommande
  plutôt MQTT/WS pour le direct. Les deux sont possibles, mais MQTT ajoute une
  dépendance et un client à maintenir. À trancher avec la décision C0.
- Sans abonnement, il est **impossible de valider l'ingestion réelle**. Le mode
  `LIVE_REPLAY_FIXTURE` permet toutefois de tester C1 (schéma, estimation),
  C2 (service avec un faux flux), C3 (SSE) et C4 (UI) hors direct.
- Le schéma, `buildProvisionalResult`, le SSE et l'UI ne dépendent pas du
  fournisseur : ils peuvent être livrés sans abonnement.

## 6. Décision requise — arrêt C0

Conformément au prompt (L40–L44 et L75–L77), **je ne passe pas à C1** avant ta
réponse. Trois options :

> **Décision du commanditaire (10 décembre 2026) : mode rejeu uniquement.**
> Aucun abonnement Sponsor, aucun appel live. C1 → C4 sont livrés avec
> `LIVE_REPLAY_FIXTURE` ; l'ingestion réelle reste désactivée par défaut.

> **Mise à jour (24 décembre 2026) :** le direct réel utilise le flux officiel
> gratuit de la F1 à la place d'OpenF1. Voir `docs/data-sources.md`.

1. **Continuer avec un abonnement Sponsor** (9,90 €/mois) : tu fournis les
   identifiants OpenF1, j'implémente C1 → C4 et je valide l'ingestion réelle
   (REST ou MQTT/WS selon ton choix).
2. **Continuer en mode rejeu uniquement** : j'implémente C1 → C4 avec
   `LIVE_REPLAY_FIXTURE`, sans aucun appel live ; le direct reste désactivé
   par défaut et pourra être activé plus tard si un abonnement est ajouté.
3. **Abandonner le Lot C** : on conserve uniquement l'historique (A3) et on
   passe à autre chose.
