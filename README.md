# CrunchRoom

Réservation de salles par QR code pour l'**UTBM Innovation Crunch Lab**.

- Les adhérents scannent le QR code collé sur une salle (ou le QR code général), choisissent un créneau et réservent en quelques secondes, **sans compte**.
- L'administration gère les salles, consulte les coordonnées, annule des réservations et bloque des salles pour des événements, **sans limite de date**.
- Interface pensée pour le mobile (réservation rapide) et pour le PC (administration), aux couleurs et polices du site [openlab.utbm.fr](https://openlab.utbm.fr/) : Montserrat, Roboto, Lato, teal `#005357`, rouge `#da322b`, boutons `#d40e41`, `#f39200`, `#2f5aae` et `#9463ae`.

## Fonctionnalités

| | Public (sans connexion) | Administration |
|---|---|---|
| Consulter le planning (jour / semaine / liste, une salle ou toutes) | ✅ | ✅ |
| Réserver | Salles publiques, **1 mois à l'avance max**, de 08:00 à 20:00, 8 h max | Toutes les salles, sans limite |
| Nom, entreprise (optionnelle), e-mail | Nom et e-mail obligatoires | Champs libres et intitulé d'événement |
| Voir l'e-mail de contact | ❌ | ✅ |
| Annuler | Sa propre réservation (lien d'annulation ou appareil utilisé) | Toutes, avec motif et e-mail de prévenance prérempli |
| Réservation forcée | — | Annule les réservations en conflit et propose de prévenir les personnes |
| Salles : ajouter, modifier (places, couleur, description, équipements, ordre), archiver | — | ✅ |
| QR codes : général + un par salle, affiches A4 imprimables, PNG/SVG | — | ✅ |
| Export CSV des réservations | — | ✅ |

Salles créées au premier démarrage, modifiables depuis l'admin :

| Salle | Places | Accès |
|---|---|---|
| Salle de réunion | 12 | public |
| Salle d'idéation | 15 | public |
| Grande salle | 100 | admin uniquement, planning visible |
| Phone Box | 4 | public |

Garde-fous contre les abus côté public : 5 réservations à venir maximum par adresse e-mail, limitation du nombre de requêtes par IP et champ piège anti-robots.

## Pages et URL (QR codes)

L'application utilise des ancres (`#/…`). Elle fonctionne donc à la racine d'un domaine comme dans un sous-dossier, sans règle de réécriture.

| URL | Page |
|---|---|
| `https://…/#/` | Planning général (QR code général) |
| `https://…/#/salle/<identifiant>` | Page d'une salle : statut en direct et réservation rapide (QR code de la salle) |
| `https://…/#/annuler/<jeton>` | Annulation par la personne ayant réservé |
| `https://…/#/admin` | Administration |

## Démarrage rapide (local)

Prérequis : **Node.js ≥ 22.13**. Aucune dépendance npm (`node:sqlite` est intégré à Node).

```bash
cd crunchroom
ADMIN_PASSWORD=admin npm start
# → http://localhost:8080
```

Tests (aucune dépendance, `node:test`) : `npm test`.

## Intégration continue

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) lance les tests sur Node 22 et 24, construit l'image Docker, vérifie que le conteneur répond, puis la pousse sur le registry privé (push sur `main` ou tag `v*` ; les pull requests construisent sans pousser). À configurer dans *Settings → Secrets and variables → Actions* : variables `REGISTRY` et `IMAGE_NAME` (défaut `crunchroom`), secrets `REGISTRY_USERNAME` et `REGISTRY_PASSWORD`.

## Déploiement

### Option A : Docker, derrière le nginx existant (recommandé)

```bash
cp .env.example .env        # définir ADMIN_PASSWORD et SESSION_SECRET (openssl rand -hex 32)
docker compose up -d --build
```

Le conteneur écoute sur `127.0.0.1:8080`. La base SQLite se trouve dans le volume `crunchroom-data`. Configuration nginx : [`deploy/nginx-docker.conf`](deploy/nginx-docker.conf).

### Option B : `index.html` servi directement par le nginx existant

Une page statique seule ne peut pas partager les réservations entre utilisateurs. Un petit service Node se charge donc de l'API `/api/`, et nginx sert les fichiers.

1. Copier `public/` vers `/var/www/crunchroom/`.
2. Copier le projet vers `/opt/crunchroom`, créer `/opt/crunchroom/.env`, puis installer [`deploy/crunchroom.service`](deploy/crunchroom.service) (systemd, `SERVE_STATIC=false`).
3. Configurer nginx avec [`deploy/nginx-static.conf`](deploy/nginx-static.conf). Le fichier contient aussi une variante pour un sous-dossier d'un site existant.

### Configuration (`.env`)

| Variable | Défaut | Rôle |
|---|---|---|
| `ADMIN_PASSWORD` | *(aléatoire, affiché dans les logs)* | Mot de passe administrateur |
| `SESSION_SECRET` | *(aléatoire à chaque démarrage)* | Signature des sessions admin |
| `BASE_URL` | adresse du navigateur | Adresse publique encodée dans les QR codes |
| `OPEN_TIME` / `CLOSE_TIME` | `08:00` / `20:00` | Plage de réservation pour le public |
| `PUBLIC_ADVANCE_MONTHS` | `1` | Horizon de réservation pour le public |
| `PUBLIC_MAX_DURATION_MIN` | `480` | Durée max d'une réservation publique |
| `PUBLIC_MAX_UPCOMING_PER_EMAIL` | `5` | Réservations à venir max par e-mail (`0` = illimité) |
| `TIMEZONE` | `Europe/Paris` | Fuseau des horaires d'ouverture |
| `TRUST_PROXY` | `false` | Lire l'IP client dans `X-Forwarded-For` (derrière nginx) |
| `SERVE_STATIC` | `true` | Servir `public/` (mettre `false` en option B) |
| `DATA_DIR` | `./data` | Dossier de la base SQLite |

### Sauvegarde

Tout tient dans un fichier : `DATA_DIR/crunchroom.db`, sauvegardable à chaud :

```bash
sqlite3 /chemin/vers/crunchroom.db ".backup crunchroom-$(date +%F).db"
```

## Architecture

```
crunchroom/
├── server/server.js     # API REST + fichiers statiques (node:http, node:sqlite) — sans dépendance
├── public/
│   ├── index.html       # coquille de l'application
│   ├── app.js           # application (JS natif) : routage, calendrier, réservation, admin, QR
│   ├── style.css        # thème Crunch Lab
│   └── vendor/qrcode.js # générateur de QR codes (qrcode-generator, MIT)
├── deploy/              # nginx (2 variantes) + service systemd
├── Dockerfile
└── docker-compose.yml
```

API principale :

- `GET /api/rooms` ; `GET /api/bookings?from=&to=&room=` (les e-mails ne sont renvoyés qu'aux administrateurs)
- `POST /api/bookings` : réservation publique avec contrôle des conflits, de l'horizon, des horaires et de la durée
- `POST /api/bookings/cancel` : annulation par jeton
- `POST /api/admin/login` (cookie HttpOnly signé) ; `GET|POST /api/admin/bookings` (`force: true` pour une réservation forcée) ; `POST /api/admin/bookings/:id/cancel`
- `POST|PUT|DELETE /api/admin/rooms[/:id]` : une salle qui a des réservations est archivée, pas supprimée

## Notes

- Les e-mails d'annulation passent par des liens `mailto:` préremplis, ouverts dans la messagerie de l'admin. Aucun serveur SMTP n'est nécessaire.
- Le logo est un mot-symbole texte « CRUNCH ROOM ». Pour utiliser le logo officiel du Crunch Lab, remplacez le contenu de `.brand` dans `public/index.html` par une balise `<img>`.
