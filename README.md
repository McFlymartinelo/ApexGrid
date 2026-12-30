# APEX GRID

Pronostics Formule 1 entre amis : ligues privées, cotes figées, scores
déterministes. Sans argent réel, sans publicité, sans lien officiel avec la F1.

Application web mobile (PWA) — interface en français, code et schéma en anglais.

> **État : Phases 1 à 7 terminées (Phase 7 en attente de validation).**
> L'application est une PWA installable avec calendrier, repli hors ligne,
> en-têtes CSP et guide de déploiement final. Aucune donnée fictive affichée.

## Stack

| Domaine | Choix |
|---|---|
| Framework | Next.js App Router, React 19, TypeScript `strict` |
| Styles | Tailwind CSS 3.4 (tokens du §9 dans `tailwind.config.ts`) |
| Fonts | Inter + JetBrains Mono via `next/font` (auto-hébergées) |
| Base | PostgreSQL 17, Drizzle ORM + migrations versionnées |
| Authentification | OTP e-mail 6 chiffres (Brevo), HMAC-SHA256, cookie JWT HS256 (`jose`) |
| Validation | Zod |
| Tâches planifiées | `node-cron` dans un worker séparé, verrous consultatifs PostgreSQL |
| Notifications | Web Push VAPID (`web-push`) + service worker |
| PWA | Manifest, icônes, service worker cache/offline, installation guidée |
| Tests | Vitest |
| Déploiement | Docker multi-stage `node:24-slim`, `output: standalone`, arm64 |

## Démarrage local

Prérequis : Node.js ≥ 22, npm, Docker.

```bash
cp .env.example .env          # renseigner les secrets plus tard
docker compose up -d db       # PostgreSQL sur localhost:5432
npm install
npm run db:migrate            # applique drizzle/
npm run db:seed               # saison active, comptes démo, ligue
npm run db:sync               # calendrier + pilotes réels depuis Jolpica
npm run dev                   # http://localhost:3000
```

Générer les deux secrets d'authentification (une valeur différente pour
chacun) :

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Les coller dans `SESSION_SECRET` et `OTP_HMAC_SECRET`. Sans eux, les routes
d'authentification renvoient une erreur de configuration. `BREVO_API_KEY`
reste optionnel en développement : le code OTP est alors écrit dans les logs.

Générer la paire VAPID pour les notifications, puis la coller dans `.env` :

```bash
npx web-push generate-vapid-keys
```

```dotenv
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:admin@example.com
```

Sans clés VAPID, le reste de l'application fonctionne : le worker ignore les
rappels et l'interface signale simplement que le push n'est pas configuré.

Le service worker est enregistré sur le build de production (et en dev si
`NEXT_PUBLIC_DEV_TOOLS=0`). Pour tester l'installation et le mode hors ligne :

```bash
NEXT_PUBLIC_DEV_TOOLS=0 npm run build && npm run start
```

Le seed est idempotent et ne crée **aucun Grand Prix, pilote ni résultat
fictif**. Pour repartir de zéro, puis recharger le calendrier réel :

```bash
npm run db:seed -- --reset
npm run db:sync
```

Compte de démonstration créé par le seed : `demo@apexgrid.local`, ligue
`TRP26F1A`. Deux comptes de ligue supplémentaires sont fournis :
`thomas@apexgrid.local` et `chloe@apexgrid.local` (connexion par OTP, code
dans les logs en développement). Les grilles et points se remplissent avec les
vraies séances et résultats synchronisés.

### Données de seed et synchronisation

- saison active `SEASON_YEAR` (2026 par défaut) ;
- comptes de démonstration et ligue `Paddock Trappes` ;
- **calendrier, séances et pilotes** importés par `npm run db:sync` depuis
  Jolpica : 23 manches 2026 réelles, horaires UTC, fuseaux des circuits ;
- cotes créées uniquement par l'admin pour les séances à venir.

> Aucune date de Grand Prix n'est calculée à partir de « aujourd'hui » : une
> saison terminée reste affichée avec ses vraies dates et ses podiums.

### Race Intelligence (V3)

Les séances terminées sont enrichies depuis OpenF1 historique (météo, relais,
arrêts, grille, drapeaux, dépassements) et Jolpica (temps au tour, vainqueurs).
Le worker remplit `session_data_blocks` toutes les 20 minutes et le briefing
du prochain circuit une fois par jour ; l'application ne fait aucun appel
externe dans le rendu.

```bash
npm run db:enrich -- --season 2026 --round 23 --limit 1
npm run db:enrich -- --briefing
```

Le direct réel vient du chronométrage officiel de la F1 (gratuit, sans compte).
Il reste désactivé par défaut : mettre `F1_LIVE_ENABLED=1` et redémarrer le
worker, qui suit alors chaque course et chaque sprint en continu. Le mode
rejeu (`npm run demo:live-replay`) alimente les mêmes écrans (écarts, pneus,
carte) sans abonnement. Détails : `docs/data-sources.md`.

## Déploiement Docker & production

```bash
cp .env.example .env
docker compose build
docker compose up -d
```

- `app` applique les migrations au démarrage (`MIGRATE_ON_START=1`), sert
  Next.js sur le port 3000 et expose `/api/health`.
- `worker` utilise la même image (`node dist/worker.mjs`), **une seule
  réplique**, migrations désactivées. Il planifie la synchronisation du
  calendrier, le verrouillage, les résultats/scores et les rappels push ; les
  verrous consultatifs PostgreSQL empêchent un double traitement.
- `db` conserve ses données dans le volume `db_data`.

Pour construire explicitement l'image arm64 :

```bash
docker buildx build --platform linux/arm64 -t apex-grid:local .
```

### Mise en production

Prérequis : Docker + Compose, un nom de domaine en HTTPS, un compte Brevo avec
un expéditeur vérifié, et les secrets ci-dessous.

Variables indispensables dans `.env` :

| Variable | Rôle |
|---|---|
| `APP_URL` | origine HTTPS publique, sans slash final (cookie `Secure`, CSRF, manifest) |
| `TRUST_PROXY_HEADERS` | `1` uniquement si un proxy de confiance écrase `X-Forwarded-For` ; sinon seul `CF-Connecting-IP` est utilisé (défaut `0` en prod) |
| `DATABASE_URL` | remplacée par Compose vers le service `db` |
| `SESSION_SECRET` | ≥ 32 octets, signature des sessions JWT |
| `OTP_HMAC_SECRET` | ≥ 32 octets, HMAC des codes OTP (valeur différente) |
| `BREVO_API_KEY` | envoi réel des codes OTP |
| `ADMIN_EMAILS` | liste séparée par virgules des admins |
| `SIGNUP_CODE` | code d'invitation demandé à la création d'un compte (majuscules ignorées) ; vide = inscription ouverte à tous. Les comptes existants n'en ont pas besoin |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Web Push |
| `NOTIFICATIONS_TIMEZONE` | fuseau du rappel de 9 h et des heures affichées dans les notifications (défaut `Europe/Paris`) |
| `SEASON_YEAR` | saison synchronisée et seedée |

```bash
docker compose build          # build arg NEXT_PUBLIC_DEV_TOOLS=0 figé
docker compose up -d
docker compose ps
curl -fsS https://votre-domaine/api/health
```

- L'image de production est construite avec `NEXT_PUBLIC_DEV_TOOLS=0` :
  simulateur, onglet dev et route `/api/dev/*` restent inactifs, même si le
  flag traîne dans l'environnement d'exécution.
- `app` applique les migrations au démarrage (`MIGRATE_ON_START=1`), sert
  Next.js sur le port 3000 et expose `/api/health`.
- `worker` utilise la même image (`node dist/worker.mjs`), **une seule
  réplique**, migrations désactivées. Il planifie la synchronisation du
  calendrier, le verrouillage, les résultats/scores et les rappels push ; les
  verrous consultatifs PostgreSQL empêchent un double traitement.
- `db` conserve ses données dans le volume `db_data`.

### Voitures 3D

Neuf écuries utilisent un modèle 3D externe (Dave Love / Tyler_Dave, CC BY 4.0,
crédité dans la fiche). Les fichiers ne vont **ni dans Git, ni dans l'image
Docker** : ils se copient à la main sur le serveur, dans `car-models/` à côté de
`docker-compose.yml`, et ne sont servis qu'aux joueurs connectés.

```bash
npm run car:models -- "F:/Modeles 3D/F1/2026"        # allège les .glb (≈ 6 Mo téléchargés par voiture)
scp -r car-models utilisateur@serveur:chemin/ApexGrid/   # copie sur le serveur
```

Les ailerons mobiles sont découpés à l'ouverture du modèle, d'après les zones de
`src/lib/car-3d/flap-zones.ts`. Le vent de l'onglet Ailerons part des mêmes zones
et de la forme de la voiture (`src/lib/car-3d/wind.mjs`). L'onglet Moteur rend la carrosserie transparente
et complète le moteur du modèle avec les pièces de l'app, d'après
`src/lib/car-3d/engine-views.ts`.

Les ombres des creux (prises d'air, roues, suspensions) sont calculées par
`car:models` et enregistrées dans chaque `.glb`. Pour les ajouter à des fichiers
déjà allégés : `npm run car:shade -- fer mer`. Un fichier sans ces ombres
s'affiche normalement.

Le dossier doit exister avant `docker compose up -d`. Un fichier manquant ou
supprimé fait revenir la voiture dessinée par l'app, sans redémarrage. Pour une
nouvelle écurie, compléter `src/lib/car-3d/external-models.ts` et
`scripts/car-models.mjs`.

### Classements des essais libres

Les classements EL/QS viennent d'OpenF1 et sont stockés en base
(`grands_prix.extra_sessions_json`). Le worker en rattrape automatiquement
**2 Grands Prix par passage** (toutes les 30 min, plus un au démarrage), du
plus récent au plus ancien.

Pour remplir immédiatement toute la saison (ou un seul week-end) après un
déploiement :

```bash
docker compose exec app node dist/practice.cjs                 # saison complète
docker compose exec app node dist/practice.cjs --round=23      # un GP
docker compose exec app node dist/practice.cjs --round=23 --force  # rafraîchir
```

Compter ≈ 40 s par Grand Prix (limite OpenF1 de 3 req/s). Redispatcher
`worker` après un déploiement suffit aussi : il rattrape les manques tout seul.

### Tester toute l'app avec un GP complet (local)

`demo:gp` joue un Grand Prix fictif de bout en bout sur la base locale, avec
les vrais services de l'app : essais, Sprint, qualifications,
course en direct (58 tours, Safety Car, abandons), résultat provisoire, pénalité
après course et scores définitifs. Sept bots remplissent une ligue `GP de test`
que tous les comptes de la base locale rejoignent.

```bash
npm run dev                          # dans un premier terminal
npm run demo:gp                      # pas à pas : Entrée pour l'étape suivante
npm run demo:gp -- --auto            # d'une traite, joue aussi pour tes comptes
npm run demo:gp -- --cleanup         # supprime le GP, la ligue et les bots
```

Chaque étape est vérifiée (verrouillage, grilles masquées puis révélées, direct
identique au résultat, badges, jokers, défis, pages de l'app) et le script sort
en erreur si un contrôle échoue. Options : `--seed=42` rejoue le même week-end,
`--speed=4` accélère le direct, `--url=` change l'adresse de l'app. Les points
du GP de test comptent dans la saison active jusqu'au `--cleanup`. Le script
refuse toute base distante ; en production, utiliser `demo:weekend`.

### Simuler un week-end de démonstration

Pour faire tester un GP complet à des amis hors week-end réel (saison terminée
ou entre deux manches), `demo:weekend` crée un faux Grand Prix `demo:weekend`
au format Sprint, avec les cotes et le duel Paddock. Chaque commande joue
ensuite une séance, quand tout le monde est prêt :

```bash
docker compose exec app node dist/weekend-demo.cjs               # créer / réinitialiser
docker compose exec app node dist/weekend-demo.cjs --sprint-qualifying  # Qualifications sprint (2 min) + résultat
docker compose exec app node dist/weekend-demo.cjs --sprint      # Sprint en direct (5 min) + résultat
docker compose exec app node dist/weekend-demo.cjs --qualifying  # Qualifications (2 min) + résultat
docker compose exec app node dist/weekend-demo.cjs --race        # Course en direct (10 min) + résultat
docker compose exec app node dist/weekend-demo.cjs --penalty     # vainqueur pénalisé, scores corrigés
docker compose exec app node dist/weekend-demo.cjs --final       # figer en FINAL
docker compose exec app node dist/weekend-demo.cjs --cleanup     # supprimer le week-end de démo
```

- Les amis créent leur compte, rejoignent la ligue, puis ouvrent le lien
  `/gp?gp=<id>&session=RACE` affiché par le script. Le direct se suit dans
  `/leagues?segment=live`.
- Chaque séance se verrouille à son propre départ et les suivantes restent
  ouvertes. La commande donne le départ ; sans elle, le verrouillage tombe
  20 h (Qualifications sprint), 24 h (Sprint), 28 h (Qualifications) et 48 h
  (Course) après la création. Le résultat n'est jamais automatique.
- C'est la règle du vrai calendrier. L'échange tardif ne s'ouvre donc plus : le
  podium reste modifiable jusqu'au départ.
- `--minutes=N` change la durée de la séance. Si `--sprint` ou `--race` est
  coupée, la relancer reprend au tour suivant.
- Les résultats sont tirés au sort à partir de l'identifiant du GP : ils
  changent à chaque création.
- Sans direct : `--lock` verrouille la prochaine séance, `--result` publie son
  résultat. À répéter pour chaque séance.

La commande sans option supprime et recrée le week-end : les grilles sont
perdues. Le GP est visible par tous les comptes et ses points comptent dans la
saison active jusqu'au `--cleanup`. En pleine saison, les pages Ligues et Jeux
suivent le vrai GP à venir : le direct de la démo n'y apparaît pas, et le script
le signale. Le calendrier Jolpica n'est pas touché, le worker ignore ce GP et le
script n'expose aucune route HTTP. En local, `npm run demo:weekend -- --qualifying`
fonctionne de la même façon.

### Mini saison de démonstration

Pour faire jouer un mini championnat de 3 manches à plusieurs (saison `2099`,
jamais activée), `demo:season` copie les pilotes et classements de la saison
active, ajoute les jokers des comptes existants et publie toutes les cotes.
Les liens affichés ouvrent chaque manche directement avec `?gp=` et la vue
d'ensemble avec `/calendar?season=2099` ; le calendrier réel et le worker ne
sont pas modifiés.

```bash
npm run demo:season                            # créer / réinitialiser les 3 manches
npm run demo:season -- --lock                  # verrouiller, révéler les grilles
npm run demo:season -- --lock --round=2        # une seule manche
npm run demo:season -- --result --round=2      # résultat plausible + scores PROVISIONAL
npm run demo:season -- --final                 # figer en FINAL
npm run demo:season -- --cleanup               # supprimer la mini saison
```

En production :

```bash
docker compose exec app node dist/season-demo.cjs
docker compose exec app node dist/season-demo.cjs --result --round=1
```

La commande sans option supprime et recrée la mini saison (les grilles
précédentes sont perdues). Recréer la mini saison réinitialise aussi les
jokers de ses participants.

**Reverse proxy** : terminer TLS devant `app`, transmettre `Host` et
`X-Forwarded-Proto`, et ne pas publier le port PostgreSQL en production
(retirer `ports` du service `db`). Le service worker, l'installation PWA et
Web Push exigent HTTPS (sauf `localhost`). Cloudflare Tunnel convient.

**Sauvegarde / restauration** :

```bash
docker exec apex-grid-db-1 pg_dump -U apexgrid -d apexgrid -Fc > apex-grid.dump
# restauration vers une base vide
cat apex-grid.dump | docker exec -i apex-grid-db-1 pg_restore -U apexgrid -d apexgrid --clean --if-exists
```

**Mise à jour** :

```bash
docker compose build && docker compose up -d
```

Les migrations sont rejouées par `app`, le worker est recréé avec la nouvelle
image. En cas de changement de `public/sw.js`, incrémenter `VERSION` : les
anciens caches sont supprimés à l'activation. Les navigateurs déjà installés
reçoivent la bannière « Nouvelle version disponible ».

**Diagnostic** : `docker compose logs -f app worker`, vérifier `/api/health`,
puis les journaux du worker (calendrier vide, VAPID absent, verrou de job). En
cas de doute sur une PWA déjà installée : « vider les données du site » dans le
navigateur, puis recharger.

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build Next.js standalone |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Tests Vitest |
| `npm run db:generate` | Génère une migration Drizzle |
| `npm run db:migrate` | Applique les migrations |
| `npm run db:seed` | Seed de développement (`--reset` pour recréer) |
| `npm run db:sync` | Synchronise le calendrier et les pilotes Jolpica |
| `npm run db:studio` | Drizzle Studio |
| `npm run demo:live-replay` | Rejoue une course live de démonstration (dev) |
| `npm run demo:weekend` | Crée / pilote un week-end de démonstration (prod incluse) |
| `npm run demo:season` | Crée / pilote la mini saison de démonstration (prod incluse) |
| `npm run build:runtime` | Bundle migrate + worker (utilisé par Docker) |

## Arborescence

```text
src/
  app/
    (app)/                 layout connecté : header + sidebar + bottom nav
      gp/ grid/ leagues/ calendar/ admin/
    login/                 connexion OTP + aide d'installation PWA iOS
    api/auth/              request-code, verify-code, signup, logout
    api/health/            liveness + sonde PostgreSQL
    api/push/              abonnement / désabonnement Web Push
    manifest.ts            manifest PWA (icônes, raccourcis, standalone)
    robots.ts              indexation interdite
    not-found.tsx          page 404 marque
  components/
    admin/                 cotes éditables, sélection de séance, résultat manuel
    auth/                  AuthPanel : OTP, compte connecté, guide PWA iOS
    calendar/              timeline des manches, cartes week-end, podium
    dev/                   simulateur de statut (dev uniquement)
    grid/                  cartes de paris, picker, breakdown, chronos
    leagues/               actions créer/rejoindre, code, grille de membre
    results/               animations des résultats : arrivée de la grille, course de ligue
    pwa/                   enregistrement SW, bannière MAJ/installation
    push/                  PushBell : permission, abonnement, désabonnement
    shell/                 brand, navigation, header, fuseau horaire
    ui/                    page header, états vides, toast
  lib/
    admin.ts               vue admin : séances, cotes, dernier résultat
    admin-types.ts         types sérialisables de l'administration
    auth/                  OTP, JWT, rate limiting, Brevo, repository, service
    calendar.ts            sections passé/en cours/à venir, points, podium
    calendar-types.ts      types sérialisables du calendrier
    db/                    client postgres.js + schéma Drizzle
    f1-metadata.ts         fuseaux des circuits, couleurs des écuries
    http/                  contrôle d'origine CSRF, IP client, erreurs API
    jobs/                  verrouillage, résultats, rappels, purge, advisory lock
    jolpica/               client HTTP, schémas Zod, normalisation des flux
    push/                  configuration VAPID et envoi Web Push
    results/               stockage des résultats, hash, recalcul, FINAL
    sync/                  synchronisation quotidienne calendrier + pilotes
    classification.ts      statuts Jolpica → Finisher / DSQ / DNS / DNF
    domain.ts              vocabulaire figé (matrice séances × paris)
    env.ts                 validation Zod de l'environnement serveur
    flags.ts               flags de développement
    grid-picks.ts          sélection/échange de pilotes sans doublon
    invite-code.ts         génération et validation des codes à 8 caractères
    league-ranking.ts      départage total → dernier FINAL → A→Z
    league-types.ts        types sérialisables de la vue Ligues
    leagues.ts             chargement serveur des ligues et du classement
    odds.ts                parsing entier des cotes + generateDefaultOdds
    prediction-visibility.ts masquage social des grilles
    prediction-write.ts    validation d'écriture d'une grille
    scoring.ts             moteur déterministe en centièmes entiers
    session-status.ts      getEffectiveStatus, verrouillage, visibilité
    weekend.ts             chargement serveur du week-end actif
    weekend-types.ts       types sérialisables vers le client
  worker/index.ts          ordonnanceur node-cron des quatre jobs
scripts/                   migrate.ts, seed.ts, sync.ts
drizzle/                   migrations SQL versionnées
docs/
  maquette.html            prototype de référence (visuel / interactions)
  jolpica-notes.md         écarts et formats de l'API, appels réels
docker/                    entrypoint
public/sw.js               service worker : cache statique, offline, push
public/offline.html        repli hors ligne autonome (sans JS applicatif)
public/icons/              icônes 192/512, maskable, Apple, badge notification
```

## Moteur déterministe (Phase 2)

Modules purs, sans base de données, sans réseau et sans horloge interne.

| Module | Rôle |
|---|---|
| `src/lib/scoring.ts` | Score d'une grille, ligne par ligne, en entiers |
| `src/lib/classification.ts` | Statuts Jolpica → catégories, podium, DNF, meilleur tour |
| `src/lib/odds.ts` | `parseOddToCents`, `formatOddCents`, `generateDefaultOdds` |
| `src/lib/session-status.ts` | `getEffectiveStatus`, verrouillage, révélation |
| `src/lib/domain.ts` | Matrice séances × paris, constantes, validation des paris |

**Formule** : `points = round(base × oddCents × pct / 10000)`, avec les cotes
converties par parsing de chaîne (`"1.25"` → `125`), jamais par
`parseFloat × 100`. Bases : podium 25, pole 15, meilleur tour 15, DNF 20.
Podium exact 125 %, autre place du podium 60 %, autres paris 100 %.

**Courbe de cotes par défaut** (rang normalisé `t = i / (N-1)`) :

```text
podium      = 125 + 1375·t^0.85   1.25 → 15.00
pole        = 130 + 1370·t^0.80   1.30 → 15.00
fastest lap = 160 + 1340·t^0.75   1.60 → 15.00
DNF         = 650 -  425·t        6.50 →  2.25
```

Podium ≤ pole ≤ meilleur tour pour chaque rang ; la cote DNF décroît quand le
pilote est plus fiable. L'admin pourra surcharger chaque valeur avant
publication.

**Règle de fermeture** : chaque grille se ferme au départ de sa propre séance.
Seul le pari pole est gelé plus tôt, au début de la séance qui le décide
(`src/lib/pole-lock.ts`) : qualifications pour la course, qualifications sprint
pour le sprint. Sans cela, la réponse serait connue avant la fermeture.

**Qualifications sprint** : chaque week-end sprint a quatre grilles. Celle-ci
demande un top 3, comme les qualifications. Jolpica ne publie pas ce résultat :
il vient d'OpenF1 (`src/lib/results/sprint-qualifying.ts`), donne aussi la pole
du sprint, et reste corrigeable dans l'admin. Il est relu le lendemain pour
prendre en compte une décision des commissaires.

**Verrouillage** : `getEffectiveStatus` promeut une séance `OPEN` en `LOCKED`
dès `now >= lock_at_utc`, même si le worker est en retard. `checkPredictionWrite`
refuse toute écriture à l'instant exact du verrouillage et pour tout statut
stocké différent de `OPEN`.

**`breakdown_json`** : une ligne par pari disponible, avec `bet`, l'identifiant
Jolpica du pilote, la cote d'origine, la base, le pourcentage appliqué, les
points et un `outcome` (`EXACT_POSITION`, `OTHER_PODIUM_POSITION`, `WIN`,
`MISS`, `LOSS`, `NOT_PREDICTED`, `PENDING_RESULT`, `MISSING_ODDS`). Un score
`complete: false` ne doit jamais être persisté : le worker attend la donnée
manquante (pole du shootout, meilleur tour, cotes).

## Authentification (Phase 3)

**Parcours** : e-mail → code OTP à 6 chiffres envoyé par Brevo → session. Un
e-mail inconnu reçoit le même accusé de réception qu'un compte existant ; le
compte n'est créé qu'après vérification, avec le choix du nom affiché.

- **Code** : RNG cryptographique (`randomInt`), 10 minutes, 5 tentatives,
  usage unique. Stocké uniquement sous forme de
  `HMAC-SHA256(OTP_HMAC_SECRET, email + code)`, comparé en temps constant
  (`timingSafeEqual`).
- **Nouveau code** : invalide le précédent. Un envoi qui échoue consomme le
  challenge pour ne laisser aucun code fantôme.
- **Inscription** : la vérification renvoie un ticket signé de 10 minutes
  (audience `signup`), utilisable uniquement pour créer le compte — jamais
  comme session.
- **Session** : JWT HS256 (`jose`), émetteur/audience vérifiés, 30 jours.
  Cookie `apex_session` : `HttpOnly`, `SameSite=Lax`, `Secure` dès que
  `APP_URL` est en HTTPS, `Path=/`.
- **Rate limiting** (fenêtre fixe PostgreSQL, réponse `429` + `Retry-After`) :
  5 demandes/10 min par e-mail, 20/10 min par IP, 10 vérifications/10 min par
  e-mail, 30/10 min par IP, 20 inscriptions/h par IP. Les clés e-mail sont
  hachées : aucune adresse en clair dans `rate_limits`.
- **CSRF** : chaque POST vérifie l'en-tête `Origin` contre `APP_URL` (et
  l'origine de la requête). Cookie `SameSite=Lax` en seconde couche.
- **Admin** : l'onglet n'apparaît que si l'e-mail de la session figure dans
  `ADMIN_EMAILS` (ou en dev avec `NEXT_PUBLIC_DEV_TOOLS=1`).
- **Développement** : sans `BREVO_API_KEY`, le code OTP est écrit dans les logs
  serveur et signalé dans l'écran de connexion. Jamais en production.

Les challenges expirés et les fenêtres de rate limiting de plus de 24 h sont
purgés par le worker lors de la synchronisation quotidienne.

## Grille & week-end (Phase 4)

Les vues `/gp` et `/grid` exigent une session (redirection vers `/login`).
Le week-end affiché est le prochain Grand Prix dont la course n'est pas
terminée, sinon la dernière manche de la saison active.

- **Statut par séance** : chaque séance a son propre statut effectif, calculé
  avec `getEffectiveStatus` ; les pastilles Q. Sprint / Sprint / Qualifs / Course et le
  compte à rebours lisent la séance sélectionnée.
- **Heures locales** : les instants UTC sont convertis dans le fuseau du
  navigateur par un composant client, sans divergence d'hydratation.
- **Sauvegarde** : Server Action `savePrediction` (`src/app/(app)/grid/actions.ts`).
  Elle authentifie la session, valide Zod, verrouille la ligne `sessions`
  (`SELECT … FOR UPDATE`), re-vérifie l'heure et le statut, l'immuabilité des
  cotes, la matrice séances × paris, les pilotes actifs, les cotes et
  l'unicité du podium, puis fait un upsert transactionnel. Toute tentative
  après le verrouillage est refusée (équivalent `409`).
- **Sélecteur** : feuille du bas, recherche insensible aux accents (nom, code,
  écurie), cotes triées, couleur d'écurie, numéro, cote du pari courant.
  Un pilote déjà sur le podium est échangé ; si la place d'origine était vide,
  elle le reste — aucun doublon, aucune copie.
- **Gain en direct** : `computePotentialScore` en centièmes entiers, recalculé
  à chaque sélection ; le détail `breakdown_json` est affiché après scoring
  (`session_scores`), avec les points réels et les cas en attente.
- **Simulateur dev** : barre de statut visible seulement avec
  `NEXT_PUBLIC_DEV_TOOLS=1` et hors production. La route `/api/dev/*` est
  également bloquée en production et exige une session. L'image Docker de
  production est construite avec le flag à `0`.
- **Masquage social** : `prediction-visibility.ts` est utilisé par la vue
  Ligues — un membre ne reçoit les choix d'un autre qu'après le statut `OPEN`,
  et jamais un non-membre.

## Ligues & classement (Phase 5)

- **Création** : nom (2–48 caractères), saison active, code d'invitation
  alphanumérique de 8 caractères généré avec `crypto.randomInt` (alphabet sans
  I/O/0/1), propriétaire ajouté comme membre, collisions de code retentées.
- **Rejointure** : code normalisé (espaces/tirets/casse), limite de 10
  tentatives/heure par utilisateur et 30/heure par IP. Un code inconnu renvoie
  une erreur générique.
- **Anti-IDOR** : `getLeaguesView` ne résout `?league=` que parmi les ligues
  dont l'utilisateur est réellement membre. Le code d'invitation n'est affiché
  qu'aux membres.
- **Classement** : somme de `session_scores` sur la saison, puis points de la
  dernière séance `FINAL`, puis ordre alphabétique français. Les points
  provisoires sont inclus et signalés.
- **Masquage** : tant que la séance est `OPEN`, les choix des autres membres ne
  sont pas transmis au rendu (`picks: null`), pas seulement cachés en CSS. Le
  propriétaire voit toujours sa grille. À partir de `LOCKED`, tous les membres
  voient les grilles.
- **Vue** : sélecteur de ligue, copie du code, sélecteur de séance qui conserve
  la ligue, classement, cartes de grille par membre (podium + Pole/MT/DNF),
  modales créer/rejoindre avec toasts et erreurs explicites.
- **Seed** : `demo@`, `thomas@` et `chloe@apexgrid.local` sont membres de
  `Paddock Trappes`. Le seed ne fabrique aucune grille : les données de jeu
  proviennent du calendrier et des résultats synchronisés.

## Synchronisation, workers & admin (Phase 6)

**Client Jolpica** (`src/lib/jolpica/`) : appels uniquement côté serveur,
cache mémoire de 10 minutes aligné sur le CDN, espacement minimal de 300 ms,
timeout de 10 s et trois tentatives avec backoff exponentiel (429/5xx).
Chaque réponse est validée par Zod ; un payload inattendu est rejeté, jamais
deviné. Les écarts connus de l'API sont documentés dans
[`docs/jolpica-notes.md`](docs/jolpica-notes.md).

**Synchronisation quotidienne** (03:00 UTC) : calendrier et pilotes de
`SEASON_YEAR`, upsert par identifiants Jolpica. Un calendrier vide ne modifie
rien. Les nouveaux Grands Prix reçoivent leurs séances en `LOCKED`, sans cotes :
une séance ne devient `OPEN` qu'après publication par l'admin. Les fuseaux des
circuits (absents de Jolpica) et les couleurs d'écuries viennent de
`src/lib/f1-metadata.ts`.

**Worker** (`src/worker/index.ts`, une seule réplique) :

| Job | Cadence | Rôle |
|---|---|---|
| Calendrier + purge | quotidien 03:00 UTC | GP, séances, pilotes, OTP/rate limits expirés |
| Verrouillage | chaque minute | `OPEN` → `LOCKED` dès `lock_at_utc` |
| Résultats & scores | toutes les 15 min | Jolpica, hash, recalcul, FINAL |
| Notifications push | toutes les 5 min | pronos du matin, 1 h avant chaque départ, score disponible |

Chaque job prend un verrou consultatif PostgreSQL (`pg_try_advisory_lock`)
sur une connexion dédiée : un second worker ou un chevauchement ne rejoue pas
le même traitement. Au démarrage, le worker lance aussi une synchronisation du
calendrier pour ne pas attendre 03:00 sur une installation neuve.

**Résultats** (`src/lib/results/`) : chaque récupération insère une ligne
d'historique avec un hash SHA-256 canonique de la classification. Les scores ne
sont recalculés que si le hash change. Une correction manuelle (`MANUAL`) est
prioritaire : le worker l'ignore sauf action admin « Récupérer Jolpica » forcée.
Un résultat incomplet (pole du shootout, meilleur tour ou cotes manquants)
laisse la séance `PROVISIONAL` sans écraser les scores existants. Le passage
automatique en `FINAL` exige 24 h après la fin de séance **et** 24 h de hash
stable ; l'admin peut aussi forcer `FINAL`.

**Admin** (`/admin`, réservé à `ADMIN_EMAILS`, ou en dev avec
`NEXT_PUBLIC_DEV_TOOLS=1`) :

- sélection de la séance, statut effectif et état des cotes ;
- génération des cotes par défaut depuis le classement pilotes, édition des
  quatre cotes par pilote, enregistrement puis publication ;
- cotes bornées `[1.25, 15.00]` et **immuables dès publication** : toute
  nouvelle écriture est refusée côté serveur, pas seulement dans l'interface ;
- publication refusée s'il manque une cote pour un pilote actif ; la séance ne
  passe `OPEN` que si son verrouillage est encore dans le futur ;
- résultat manuel (podium, pole, meilleur tour, DNF) avec validation des
  doublons et recalcul immédiat ;
- boutons « Forcer recalcul », « Récupérer Jolpica » et « Passer en FINAL ».

## Web Push (Phase 6)

- **Abonnement** : cloche dans l'en-tête, permission navigateur, abonnement
  `PushManager` avec la clé VAPID publique fournie par le serveur. Les routes
  `/api/push/subscribe` et `/api/push/unsubscribe` exigent une session, une
  origine autorisée et un endpoint HTTPS ; l'abonnement est unique par endpoint
  et rattaché à l'utilisateur courant.
- **Service worker** `public/sw.js` : gère aussi le cache PWA et le repli hors
  ligne depuis la Phase 7. Le clic de notification ouvre la grille de la
  séance concernée avec le contexte `gp` + type.
- **Notifications du week-end**, une seule fois par joueur (`notification_log`) :
  - **9 h** (`NOTIFICATIONS_TIMEZONE`) : membres de ligue à qui il manque une
    grille `OPEN` ou une pole qui se ferme d'ici le lendemain matin. Des
    qualifications à 6 h sont donc annoncées la veille ;
  - **1 h avant** les qualifications, les qualifications sprint, le sprint et la
    course : tous les membres, avec la grille ou la pole manquante qui se ferme
    à ce départ ;
  - **score disponible** : joueurs dont le score officiel vient d'être calculé,
    pour une séance terminée depuis moins de 48 h.

  Un envoi échoué est retenté au passage suivant ; les abonnements morts
  (404/410) sont supprimés.
- **iOS** : l'interface explique d'installer la PWA sur l'écran d'accueil
  (iOS 16.4+) avant d'activer les notifications.
- **Sans clés VAPID** : le worker saute les rappels et l'interface l'indique.
- **Si la cloche affiche « notifications non configurées »** : générer les clés
  avec `npx web-push generate-vapid-keys`, les placer dans le `.env` utilisé par
  **l'app et le worker**, puis recréer les conteneurs
  (`docker compose up -d --force-recreate app worker`) ou relancer `npm run dev`.
  Une simple modification du `.env` ne met pas à jour un conteneur existant.

## Calendrier (Phase 7)

`/calendar` affiche la saison active en trois groupes : **manche en cours**,
**manches à venir**, **manches passées** (les plus récentes d'abord). Une manche
est « en cours » entre le début de sa première séance et la fin de sa dernière.

- Chaque carte montre le round, le circuit, le pays, l'heure locale de la
  course, le statut agrégé du week-end, les points du joueur (provisoires
  signalés) et le podium officiel de la course quand un résultat existe.
- Les séances sont cliquables avec leur heure locale et leur statut effectif ;
  elles ouvrent `/grid?gp=<id>&session=<type>`. Le lien « Voir le week-end »
  ouvre `/gp?gp=<id>&session=RACE`.
- `getWeekendView` accepte désormais un `gp` explicite : `/gp` et `/grid`
  peuvent afficher n'importe quelle manche de la saison, pas seulement la
  manche active. Les pastilles de séance, les liens de grille et les rappels
  push conservent ce contexte.
- **Saison 2026** : 23 manches réelles synchronisées depuis Jolpica, avec les
  noms de Grands Prix et pays en français, les dates UTC et les fuseaux des
  circuits. Une saison terminée affiche une bannière « Saison terminée » et
  reste entièrement consultable.
- Aucune donnée n'est inventée : une saison vide, un week-end sans résultat ou
  sans points affiche un état explicite.

## Animations des résultats

Quand une séance est notée, deux animations rejouent le résultat avec les
voitures 3D vues de dessus :

- **Arrivée de la grille** (`/gp`) : les voitures passent de leur place
  pronostiquée à leur place officielle, puis les points s'additionnent.
- **Course de la ligue** (`/leagues`, onglet Classement) : chaque membre avance
  selon les points de chaque place, de la dernière à la première. Elle porte sur
  la dernière séance notée de la saison et demande au moins deux grilles. Au-delà
  de cinq membres, elle montre les cinq meilleurs, toujours avec le joueur.

Les paris bonus, le Paddock, les jokers et la série sont ajoutés à la fin, pour
tomber sur le vrai total. Chaque animation s'ouvre seule une fois par résultat et
par appareil (`localStorage`), puis se relance avec son bouton. Avec les
animations réduites du système, rien ne s'ouvre seul et le bouton affiche
directement l'état final.

## PWA, hors ligne & installation (Phase 7)

- **Manifest** (`src/app/manifest.ts`) : nom, `start_url=/gp`, affichage
  `standalone`, fond/thème `#0B0D12`, icônes 192/512, maskable, Apple Touch et
  raccourcis Week-end / Grille / Calendrier / Ligues.
- **Icônes** générées à partir de la marque existante : `public/icons/`
  (192, 512, maskable 512, Apple 180, badge notification 96).
- **Service worker** (`public/sw.js`, versionné) :
  - précache du repli hors ligne, du manifest et des icônes ;
  - cache-first pour `/_next/static/*`, les polices et les images statiques ;
  - network-first pour les navigations et les payloads RSC, avec repli vers
    `offline.html` en cas de panne réseau ou de 502/503/504 ;
  - **aucune page privée, réponse API ou requête authentifiée n'est mise en
    cache** ; les anciens caches sont supprimés à l'activation ;
  - les handlers push / clic de notification restent actifs.
- **Repli hors ligne** : `public/offline.html` est autonome (CSS et SVG
  inline, aucun chunk Next), donc il s'affiche même si les assets applicatifs
  ne sont pas disponibles. Il rappelle que les données de compte ne sont pas
  stockées sur l'appareil.
- **Enregistrement** : production, ou dev avec `NEXT_PUBLIC_DEV_TOOLS=0`.
  Une bannière propose « Nouvelle version disponible » (`SKIP_WAITING` puis
  rechargement) et « Installer APEX GRID » quand le navigateur émet
  `beforeinstallprompt`. Le refus d'installation est mémorisé 7 jours. Sur
  iOS, l'aide d'installation est fournie dans la connexion et la modale push.
- **CSP et en-têtes** : `default-src 'self'`, scripts/styles inline du App
  Router, `worker-src 'self' blob:`, `frame-ancestors 'none'`, `object-src
  'none'`, HSTS en production, `Cache-Control` no-store sur `sw.js`,
  `Service-Worker-Allowed: /`. `/robots.txt` interdit toute indexation.
- **Finitions** : lien d'évitement vers le contenu, page 404 de marque,
  thème sombre déclaré, audit Lighthouse accessibilité / bonnes pratiques /
  SEO à 100 sur `/calendar`.
- **Mobile** : coque `min-w-0` sans débordement horizontal (vérifié de 320 à
  390 px), en-tête compact sous 380 px, barre inférieure à libellés courts,
  cotes admin en cartes sous 768 px, bannière PWA réduite à une ligne.



## Choix et écarts signalés

- **Tailwind 3.4** plutôt que 4 : le brief impose des tokens nommés dans
  `tailwind.config` ; la v4 les déplace dans le CSS.
- **Next.js 16 / React 19** : versions courantes, App Router et build
  standalone compatibles arm64.
- **Admin** : onglet visible si le compte connecté figure dans
  `ADMIN_EMAILS`, ou en développement avec `NEXT_PUBLIC_DEV_TOOLS=1`. Le flag
  est ignoré dès que `NODE_ENV=production`. Le panneau est livré en Phase 6 ;
  la page reste protégée par un écran « accès réservé ».
- **Barre de simulation** : réintroduite en Phase 4, uniquement derrière
  `NEXT_PUBLIC_DEV_TOOLS=1` et désactivée en production (route API comprise).
- **Fuseau des circuits** : absent de Jolpica, mapping statique dans
  `src/lib/f1-metadata.ts` (voir `docs/jolpica-notes.md` §3.1).
- **PWA** : manifest, service worker, repli hors ligne et installation livrés
  en Phase 7. Le cache ne contient aucune page privée : le mode hors ligne
  affiche un écran de repli, pas les grilles ou résultats de l'utilisateur.
- **Sélection d'une manche** : `/gp` et `/grid` acceptent `?gp=<id>` pour
  ouvrir n'importe quel week-end depuis le calendrier ; sans paramètre, la
  manche active reste choisie automatiquement.
- **Worker ESM** : le worker est empaqueté en ESM (`dist/worker.mjs`) car
  `node-cron` lit `import.meta.url` ; un banner `createRequire` couvre les
  dépendances CommonJS (`web-push`). `next build` reste inchangé.
- **Tests** : `rollup` est résolu vers `@rollup/wasm-node` via un `override`
  npm, car le binaire natif est bloqué par la politique App Control de ce
  poste Windows. À retirer sur une machine non contrainte si les performances
  de Vitest importent.

## Maquette de référence

Le prototype interactif fourni est conservé tel quel dans
[`docs/maquette.html`](docs/maquette.html). Il fait foi pour le visuel et les
interactions ; les règles métier restent celles du brief.

## Sécurité (déjà en place)

- En-têtes `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, HSTS en production, et CSP restrictive
  (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`).
- Service worker en cache-first uniquement pour les assets statiques ; aucune
  page authentifiée, réponse API ou donnée de compte n'est mise en cache.
- `sw.js` servi en no-store avec `Service-Worker-Allowed: /` ; anciens caches
  supprimés à chaque changement de version.
- `DATABASE_URL` lu uniquement côté serveur, client créé à la demande (aucun
  accès base au build).
- OTP uniquement stocké en HMAC, comparaison en temps constant, 5 tentatives,
  expiration et usage unique.
- Rate limiting en base (IP + e-mail), clés e-mail hachées.
- Cookie de session `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS, JWT signé.
- Contrôle `Origin` sur toutes les routes auth (CSRF).
- Server Actions natives pour la sauvegarde de grille : contrôle d'accès et de
  verrouillage rejoué côté serveur à chaque écriture.
- Admin vérifié à chaque action (`ADMIN_EMAILS`), cotes immuables relues sous
  verrou de ligne (`SELECT … FOR UPDATE`) avant toute écriture ou publication.
- Abonnements push liés à l'utilisateur authentifié, endpoints HTTPS uniquement,
  contrôle d'origine sur l'abonnement et le désabonnement.
- Résultats et scores recalculés avec verrou de ligne ; une séance `FINAL`
  n'est pas modifiée par le worker.
- Codes d'invitation générés cryptographiquement, rejointure rate-limitée,
  accès aux ligues vérifié par adhésion (anti-IDOR).
- Grilles des autres membres absentes de la réponse tant que la séance est
  `OPEN` (pas seulement masquées en CSS).
- Réponse identique pour un e-mail connu ou inconnu (pas d'énumération).
- Validation Zod sur toutes les entrées ; aucune erreur interne renvoyée au
  client.
- Contraintes d'intégrité en base : podium sans doublon, cotes bornées,
  codes d'invitation au format `[A-Z0-9]{8}`, e-mail en minuscules, saison
  active unique.
- Aucun secret versionné ; `.env` ignoré.

## Phases

1. **Fondations — terminée.** Arborescence, Docker arm64, schéma, seed,
   notes Jolpica, layout et navigation.
2. **Moteur — terminée.** Scoring entier, classification, cotes,
   verrouillage, règles de paris.
3. **Authentification — terminée.** OTP Brevo, session JWT,
   rate limiting, écrans de connexion et guide PWA.
4. **Grille & week-end — terminée (à valider).** Sauvegarde verrouillée,
   sélecteur sans doublon, gain en direct, score réel, simulateur dev + 186 tests.
5. **Ligues & classement — terminée (à valider).** Création/rejointure,
   classement avec départage, masquage anti-copie, 194 tests.
6. **Synchronisation, admin & push — terminée (à valider).** Client Jolpica,
   calendrier quotidien, verrouillage/résultats/rappels, admin cotes et
   résultats, Web Push VAPID. L'image Docker de production et le worker ont été
   reconstruits et vérifiés (dev tools absents, route dev en 404).
7. **PWA, calendrier & finitions — terminée (à valider).** Manifest et icônes,
   service worker avec cache statique et repli hors ligne autonome, bannière
   de mise à jour et installation, calendrier réel synchronisé (manches,
   dates, fuseaux, noms français, podiums), sélection de manche, CSP, page 404,
   page d'évitement, robots, 231 tests, README de déploiement.
