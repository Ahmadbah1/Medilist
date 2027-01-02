# MediList 🇨🇲

<p align="center"><img src="client/public/logo-full.png" alt="Logo MediList — capsule rouge et blanche sur fond vert" width="150"></p>

**Initiative citoyenne pour un avenir radieux**

Application web full-stack de comparaison communautaire de prix de médicaments au Cameroun :
trouver un prix → partager un prix → vérifier l'information → comparer les prix.

MediList est une plateforme citoyenne, collaborative et informative. Ce n'est **pas** une pharmacie
en ligne, ni un service de diagnostic, de prescription ou de recommandation médicale personnalisée.
Les prix affichés sont des informations communautaires à vérifier auprès de la pharmacie ou d'un
professionnel de santé.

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

Licence : projet communautaire — voir l'historique du dépôt.
