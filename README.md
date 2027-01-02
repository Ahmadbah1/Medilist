# MediList 🇨🇲

<p align="center"><img src="client/public/logo-full.png" alt="Logo MediList — capsule rouge et blanche sur fond vert" width="150"></p>

**Initiative citoyenne pour un avenir radieux**

Application web full-stack de comparaison communautaire de prix de médicaments au Cameroun :
trouver un prix → partager un prix → vérifier l'information → comparer les prix.

MediList est une plateforme citoyenne, collaborative et informative. Ce n'est **pas** une pharmacie
en ligne, ni un service de diagnostic, de prescription ou de recommandation médicale personnalisée.
Les prix affichés sont des informations communautaires à vérifier auprès de la pharmacie ou d'un
professionnel de santé.

## Architecture (simplicité d'abord)

Un seul processus Node.js sert l'API et le frontend — **aucune infrastructure externe** (pas de Redis,
pas de serveur séparé). Le choix suit le principe « utiliser la plateforme de façon native » :

| Fonction | Solution retenue |
|---|---|
| Frontend | React + Vite (mobile-first, léger) |
| Backend / API | Express (Node 22) |
| Base de données | SQLite via `node:sqlite` intégré à Node (un fichier, WAL, clés étrangères) |
| Authentification | JWT en cookie `httpOnly` + CSRF double-submit, mots de passe `bcryptjs` |
| Stockage des preuves | Fichiers sur disque (volume persistant), validation MIME/taille |
| E-mail (récupération mot de passe) | SMTP configurable (ex. Brevo, plan gratuit 300/jour) ; repli « stub » (logs) sans configuration |
| Hébergement | Un conteneur Docker (ou tout hôte Node 22) : voir déploiement |

SQLite est intégré à Node 22 (`node:sqlite`) : aucune compilation native (donc aucun `better-sqlite3`),
aucun service à opérer. C'est suffisant et fiable pour le MVP communautaire ; la couche d'accès se limite
à des requêtes SQL explicites, ce qui laisse la porte ouverte à une migration ultérieure si nécessaire.

## Fonctionnalités

- **Recherche de médicaments** insensible à la casse, aux accents et partielle, par nom commercial,
  principe actif et alias ; un médicament est identifié par nom + principe actif + dosage + forme +
  conditionnement (deux conditionnements différents = deux produits différents).
- **Relevés de prix (PriceReport)** : prix > 0, devise XAF, date d'observation obligatoire,
  médicament + pharmacie + auteur obligatoires. Types REGULAR / PROMOTIONAL / UNKNOWN toujours distingués.
  **Classement par défaut : prix croissant** — le Trust Score ne modifie jamais cet ordre.
- **Trust Score 0–100** = Fraîcheur (30) + Confirmations (25) + Preuve (20) + Fiabilité auteur (15) +
  Cohérence (10), seuils et pondérations **configurables** (super-admin). Historique obligatoire
  (`TRUST_SCORE_HISTORY`), jamais écrasé. Niveaux 0–39 faible, 40–69 modérée, 70–84 bonne, 85–100 forte.
- **Anti-auto-confirmation absolue, côté serveur** : l'auteur ne peut jamais confirmer son propre relevé
  (`403`), une pharmacie ne peut pas confirmer les relevés de sa propre pharmacie, une seule confirmation
  par utilisateur (`UNIQUE(priceReportId, userId)`), jamais de confiance envers un `userId` du frontend.
  Pondération selon le niveau du confirmateur, rendements décroissants, plafond d'influence individuelle,
  pondération réduite en cas de signaux de comptes liés (jamais de bannissement automatique).
- **Preuves** : reçu / étiquette / photo produit (JPG/PNG/WebP, 5 Mo max). « Preuve fournie » vs
  « Sans preuve » ; une photo ne garantit pas l'authenticité.
- **Fraîcheur affichée** (récent / ancien / nécessite une vérification) ; les anciens prix sont conservés
  dans l'historique, jamais supprimés automatiquement. Détection de doublons avant publication (nouvelle
  observation toujours possible).
- **Géographie structurée** Région → Ville → Quartier → Pharmacie (10 régions du Cameroun seedées).
  Distance calculée uniquement si la pharmacie a des coordonnées **et** l'utilisateur autorise sa
  position (« À environ 1,2 km »), sinon « Ville · Quartier ». Géolocalisation facultative.
- **Communauté** : publications (discussion/question/alerte/relevé lié), commentaires imbriqués (profondeur
  limitée), votes, sauvegardes, suivi de médicaments, notifications (confirmations, nouveaux prix suivis,
  réponses, modération) avec anti-spam.
- **Signalements** (médicament via ses relevés, prix, publication, commentaire, utilisateur, pharmacie) :
  un signalement ne diminue jamais automatiquement un Trust Score ; examen humain, sanctions graduées.
- **Modération** : dashboard, files par statut, actions auditées (avertir, masquer, retirer, restaurer,
  marquer obsolète, suspendre, bannir), journal d'audit non modifiable par les utilisateurs ordinaires.
- **Administration** : chiffres réels uniquement, utilisateurs et rôles (seul un SUPER_ADMIN attribue
  ADMIN/SUPER_ADMIN), médicaments et alias, catégories, pharmacies et vérifications, prix, géographie,
  signalements, modérateurs, statistiques, configuration des seuils.
- **Espace pharmacie** : fiche officielle, statistiques, prix associés, membres. Une pharmacie ne peut
  jamais payer pour améliorer son classement, son Trust Score ou supprimer les prix d'autres contributeurs.
- **Rôles** : VISITEUR (lecture seule), MEMBER, TRUSTED_CONTRIBUTOR, HEALTH_PROFESSIONAL (badge
  « Professionnel de santé vérifié »), PHARMACY, MODERATOR, ADMIN, SUPER_ADMIN — permissions vérifiées
  côté serveur à chaque requête. Statuts ACTIVE / SUSPENDED / BANNED / DELETED / PENDING_VERIFICATION.
- **Réputation utilisateur** distincte du Trust Score d'un prix et de la vérification d'une pharmacie.
- **Confidentialité** : e-mail, téléphone, IP et signaux anti-fraude jamais exposés publiquement (profils
  publics minimaux). Suppression de compte avec anonymisation (« Utilisateur supprimé »), contributions
  conservées dans l'historique.
- **Sécurité** : injection SQL impossible (requêtes préparées), XSS (React échappe par défaut, aucun HTML
  injecté), CSRF double-submit sur les mutations par cookie, rate limiting par type d'action, validation
  des fichiers et limites de taille, en-têtes de sécurité, audit des actions sensibles.

## Démarrage rapide

Prérequis : Node.js 22+.

```bash
npm install
npm run build     # compile le frontend dans client/dist
npm start         # API + frontend sur http://localhost:3000
```

Au premier démarrage, un jeu de données de démonstration est créé et **clairement identifié**
« DONNÉE DE DÉMONSTRATION » (prix, pharmacies et utilisateurs fictifs — jamais présentés comme réels).
La base est créée dans `data/medilist.db`.

Développement :

```bash
npm run dev          # API seule sur :3000 (recharge non automatique)
npm run client-dev   # Vite sur :5173, proxy /api -> :3000 (terminal séparé)
```

## Comptes de démonstration

Mot de passe commun : **`demo12345`** (mode démonstration uniquement).

| Utilisateur | Rôle |
|---|---|
| `superadmin` | SUPER_ADMIN |
| `admin` | ADMIN |
| `moderator` | MODERATOR |
| `pharmacienne` | PHARMACY (gère la Pharmacie Démo Bastos) |
| `drkamga` | HEALTH_PROFESSIONAL (vérifié) |
| `trustedcontributor` | TRUSTED_CONTRIBUTOR |
| `member` / `member2` / `member3` | MEMBER |

## Tests

```bash
npm test
```

La suite (`tests/e2e.js`) démarre un serveur isolé sur une base temporaire et vérifie 54 assertions :
authentification (inscription, connexion, récupération), recherche accentuée/alias, classement des prix,
publication + preuve, **anti-auto-confirmation, double confirmation, pharmacie, faux `userId`**,
communauté (post/commentaire/vote/sauvegarde/suivi), signalement → modération → audit, permissions par rôle,
confidentialité des profils publics, configuration réservée au SUPER_ADMIN, déconnexion.

## Déploiement

Le plus simple : un seul conteneur Docker.

```bash
export JWT_SECRET="$(openssl rand -hex 32)"   # secret fort et stable — obligatoire en production
docker compose up -d --build
```

- L'application écoute sur `PORT` (défaut 3000) ; placez-la derrière votre reverse-proxy HTTPS habituel.
- **Persistez les volumes** `data/` (base SQLite) et `server/data/uploads/` (preuves) : ce sont les
  seules données d'état. Sauvegardez le fichier SQLite régulièrement (arrêt bref ou `.backup`).
- Variables : `PORT`, `NODE_ENV=production`, `JWT_SECRET`, `MEDILIST_DB` (optionnel), `SMTP_*` + `APP_URL` (optionnel, voir ci-dessous).
- Sans Docker : tout hôte Node 22 avec volume persistant fonctionne (`npm ci && npm run build && npm start`).
- Les serveurs *serverless* éphémères ne conviennent pas à la production de cette architecture
  (base fichier) : préférer un conteneur/un VPS — c'est aussi l'option la moins coûteuse pour ce modèle.
  (Une démo jetable sur Vercel est toutefois possible, voir ci-dessous.)

### Déploiement Vercel (démonstration uniquement)

Le dépôt inclut `vercel.json` (build Vite vers `client/dist`, `/api/*` réécrit vers la fonction serverless
`api/index.js`) : le site se déploie et fonctionne, mais le disque Vercel est **éphémère** — la base SQLite
et les preuves vivent dans `/tmp` et sont re-seedées à froid ; comptes et contributions créés ne persistent
pas entre les redémarrages de conteneurs. Pensez à définir `JWT_SECRET` (et `APP_URL`, `SMTP_*`) dans
**Settings → Environment Variables** du projet Vercel. Pour un usage réel, déployer l'image Docker sur un
hôte avec volume persistant.

### Mise en production — points de vigilance

1. Définir `JWT_SECRET` (le serveur journalise un avertissement s'il est absent en production).
2. Désactiver le mode démonstration (`demo_mode`) via l'administration (SUPER_ADMIN) une fois les données
   réelles importées, et créer les vrais comptes staff (ne pas garder les comptes `demo12345`).
3. **E-mail de récupération** : configurer un SMTP transactionnel (Brevo — plan gratuit 300 e-mails/jour :
   `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_USER` = identifiant SMTP et `SMTP_PASS` = *clé SMTP*
   du compte Brevo, `SMTP_FROM` = expéditeur vérifié, `APP_URL` = domaine public du site). Sans SMTP configuré,
   le lien de réinitialisation reste écrit dans les logs du serveur (développement uniquement) et n'est exposé
   à l'API (`devToken`) qu'en mode démonstration sans SMTP. Authentifier le domaine (SPF/DKIM) sinon les
   e-mails partiront en spam.
4. **Connexion Google (optionnelle)** : définir `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` — créer un
   identifiant OAuth « Application Web » dans la console Google Cloud et y déclarer comme URI de
   redirection `https://<domaine-public>/api/auth/google/callback` (plus
   `http://localhost:3000/api/auth/google/callback` en développement). Le bouton « Continuer avec Google »
   n'apparaît sur les pages connexion/inscription que si ces variables sont définies ; le premier passage
   crée le compte (rôle MEMBER), les suivants retrouvent le même compte — un compte existant avec le même
   e-mail vérifié est lié automatiquement, et un mot de passe classique peut être défini ensuite via
   « Mot de passe oublié ».
5. Images de preuve : validation stricte MIME/taille côté serveur ; compression/retrait EXIF non intégrés
   au MVP (pas de dépendance native) — à ajouter si le volume le justifie.
5. PWA : manifeste fourni (`client/public/manifest.webmanifest`) ; un service worker reste optionnel.

## Parcours MVP couvert de bout en bout

Créer un compte → rechercher → comparer les prix → consulter la pharmacie → publier un prix (avec preuve
facultative) → faire confirmer par la communauté → Trust Score calculé et historisé → signaler →
modérer (décision auditée et notifiée).

## Structure

```
server/            API Express (routes par domaine, trust.js = moteur de confiance)
  schema.sql       Schéma SQLite complet
  seed.js          Données de démonstration (idempotent)
client/src/        SPA React (pages par domaine, composants UI, contexte d'auth)
tests/e2e.js       Suite de tests bout-en-bout
data/              Base SQLite (créée au démarrage, non versionnée)
Dockerfile         Image de production unique
```

Licence : projet communautaire — voir l'historique du dépôt.
