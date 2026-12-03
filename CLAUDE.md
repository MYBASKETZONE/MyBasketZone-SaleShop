# Mybasketzone — contexte pour Claude Code

Plateforme de vente de sneakers (« baskets ») pour la boutique Mybasketzone, au Bénin.
CTO : Wesley. Démarrage le 16 nov. 2026, mise en ligne prévue fin de semaine 6 (vers le 27 déc. 2026).

## Ce qu'on construit

Une seule application **Next.js** avec deux espaces :

- **Site client** (web mobile-first, rien à installer) : catalogue, panier (3 paires max), commande,
  page de suivi par lien unique, précommandes, avis vérifiés. Pas de compte client : le client est
  identifié par son numéro WhatsApp.
- **Back-office** (PWA installable, réservé au personnel) : produits et stock, commandes, précommandes,
  codes promo, avis, saisies hors plateforme, rapports, paramètres.

Le paiement et la livraison se font **hors application**, sur WhatsApp. L'application ne connaît
que le statut que le personnel enregistre.

## Documents à lire avant de coder

| Fichier | Contenu | Priorité |
|---|---|---|
| `docs/cahier-des-charges.md` | Le CdC v2 : périmètre, rôles, règles métier, stack, exigences | Référence |
| `docs/decisions.md` | Décisions prises **après** le CdC (réunion du 22 nov., revue de maquette). **Prévaut sur le CdC en cas de conflit.** | Avant toute fonctionnalité |
| `docs/design/back-office/` | Maquette **ATELIER** du back-office : CSS des tokens et composants, un fichier et une capture par écran | Avant tout écran du back-office |
| `docs/design/client/` | Maquette **« Torn » V2 · Moderne déchiré** du site client (mobile + desktop). Voir son README | Avant tout écran client |

En cas de doute sur une règle métier non tranchée dans ces documents : **demander**, ne pas inventer.
Les points encore ouverts sont listés à la fin de `docs/decisions.md`.

## Stack

- Next.js (App Router), TypeScript strict
- PostgreSQL sur **Neon**, ORM **Drizzle** (migrations via drizzle-kit)
- **Better Auth** : email + mot de passe pour le personnel, 3 rôles
- PWA : manifest + service worker (Serwist), Web Push (VAPID)
- Images : Cloudinary ou équivalent
- Tâches planifiées : **cron-job.org** qui appelle des routes API protégées par une clé secrète
- Hébergement : Netlify Free pendant le développement (production à choisir avant la semaine 6)

## Règles techniques non négociables

1. **Montants en entiers, en FCFA.** Jamais de flottants pour l'argent. Affichage : espace insécable
   pour les milliers, suivi de « FCFA » (ex. `65 000 FCFA`).
2. **Jamais de double vente.** La réservation d'une paire passe par une seule requête conditionnelle
   dans une transaction, du type `UPDATE … SET … WHERE disponible > 0 RETURNING …`. Si aucune ligne
   n'est renvoyée, la paire n'est plus disponible.
3. **Transactions et Neon :** le driver `neon-http` ne gère pas les transactions interactives.
   Utiliser le driver WebSocket / Pool (`@neondatabase/serverless` Pool + `drizzle-orm/neon-serverless`)
   pour les routes qui réservent, paient, annulent ou échangent.
4. **Stock disponible calculé en direct** = stock − réservations encore valides − vendues.
   Une réservation expirée cesse de compter dès son heure d'expiration, sans attendre le cron.
   Le cron (1 fois par heure, de 8 h à 23 h) ne fait qu'enregistrer le statut « Interrompue ».
5. **Références de commande et liens de suivi aléatoires**, jamais séquentiels ni devinables.
6. **Panier côté serveur**, lié à un identifiant anonyme dans un cookie httpOnly (Safari efface le
   stockage local des sites non installés).
7. **Droits vérifiés côté serveur** à chaque action (server actions et routes API). Côté interface,
   un menu interdit à un rôle est **masqué**, jamais grisé.
8. **Journal d'audit** : toute action financière ou de stock garde son auteur et sa date.
   On ne supprime pas une saisie financière : on la compense par une correction inverse.
9. **Neon Free** : pas de ping pour garder la base éveillée. Catalogue et fiches produits mis en cache,
   invalidés à chaque modification de produit ou de stock.
10. **Fuseau horaire** : `Africa/Porto-Novo` (UTC+1) pour les heures de service, les périodes de
    rapport et l'affichage. Stocker en UTC (`timestamptz`).

## Design

Deux directions artistiques distinctes, **à ne jamais mélanger** :
- **Site client** : « Torn » V2 (papier déchiré), dans `docs/design/client/`. Commencer par son README,
  puis `V2Systeme.dc.html`. Tokens et composants : `docs/design/client/styles/` ; bords déchirés :
  `docs/design/client/torn/torn.ts` ; captures de référence : `docs/design/client/captures/`.
  Ses styles vivent sous le groupe de routes client uniquement.
- **Back-office** : ATELIER, dans `docs/design/back-office/`. Ses styles vivent sous `/admin` uniquement.

Back-office (ATELIER) :

- Tokens et composants dans `docs/design/back-office/styles/` : les reprendre
  tels quels (variables CSS, thèmes `.t-paper` clair et `.t-ink` sombre « Encre »).
- Les fichiers `*.dc.html` (client comme back-office) sont des **spécifications**, pas du code à importer.
  Le haut du fichier est le gabarit HTML (`{{valeur}}`, `<sc-if>`, `<sc-for>`) ; la classe `Component`
  en bas contient les données de démo et la logique de l'écran (validations, transitions de statut,
  calculs). Reproduire la mise en page et la logique en composants React.
- `docs/design/back-office/captures/{desktop,mobile}/<Écran>.png` : rendu de référence de chaque écran (desktop 1440 px,
  mobile 390 px, thème clair, rôle Administrateur sauf Saisies). **Pour chaque écran codé, comparer
  le rendu à sa capture** (même structure, espacements, couleurs, typo) avant de le considérer terminé.
- Polices : Inter, Unbounded, Montserrat Light, chargées avec `next/font`. Ne pas laisser les styles
  par défaut de create-next-app (globals.css, Tailwind preflight) écraser les tokens ATELIER.
- Navigation identique partout : sidebar fixe sur desktop ; sur mobile, une tab bar
  Accueil / Commandes / Stock / Plus et un bouton + « Nouvelle vente ».
- Langue de l'interface : français. Accessibilité : vrais `<button>`, labels sur les champs,
  `aria-pressed` sur les boutons bascule, zones tactiles de 44 px minimum sur mobile.

## Conventions de code

- Structure proposée (à ajuster une fois le repo créé) :
  - `src/app/(client)/…` : site client
  - `src/app/admin/…` : back-office
  - `src/db/schema.ts` : schéma Drizzle
  - `src/db/queries/…` : accès aux données
  - `src/lib/rules/…` : règles métier pures (calcul du bénéfice, du stock disponible, validation des codes promo…), testées unitairement
  - `src/app/api/cron/…` : routes appelées par cron-job.org
- Règles métier dans des fonctions pures et testées, pas dans les composants.
- Code et noms techniques en anglais ; textes affichés en français.
- Pas de nouvelle dépendance sans le signaler.

## Façon de travailler

- Une tâche bornée à la fois (un écran, une table, une règle). Proposer un plan court avant
  un changement qui touche plusieurs fichiers.
- Après chaque fonctionnalité : lancer le typage, le lint et les tests.
- Netlify Free consomme des crédits à chaque mise en production : tester en local et ne déployer
  qu'en fin de lot ou pour une démonstration.
- Quand une nouvelle décision est prise, l'ajouter à `docs/decisions.md`.

## Commandes

À compléter une fois le projet initialisé (dev, build, lint, tests, `drizzle-kit generate` / `migrate`).
