# Mybasketzone

Plateforme de vente de sneakers de la boutique Mybasketzone (Bénin) : une seule application **Next.js** avec

- un **site client** web mobile-first, sans compte (le client est identifié par son numéro WhatsApp) : catalogue,
  panier (3 paires max), commande, suivi par lien unique, précommandes, avis vérifiés ;
- un **back-office** installable (PWA) réservé au personnel : produits et stock, commandes, précommandes, codes promo,
  avis, saisies hors plateforme, rapports, paramètres.

Le paiement et la livraison se font **hors application**, sur WhatsApp : l'application ne connaît que le statut
saisi par le personnel.

## Documents de référence

| Fichier | Contenu |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Règles techniques non négociables et façon de travailler |
| [`docs/cahier-des-charges.md`](docs/cahier-des-charges.md) | Cahier des charges v2 : périmètre, rôles, règles métier |
| [`docs/decisions.md`](docs/decisions.md) | Décisions prises après le cahier des charges (**prévaut en cas de conflit**) et points ouverts |
| [`docs/design/client/`](docs/design/client) | Maquette « Torn » du site client |
| [`docs/design/back-office/`](docs/design/back-office) | Maquette ATELIER du back-office |

## Stack

Next.js (App Router, `cacheComponents`), TypeScript strict · PostgreSQL sur **Neon** + **Drizzle** · **Better Auth**
(email + mot de passe, 3 rôles) · Web Push (VAPID) · Cloudinary (photos) · tâches planifiées par **cron-job.org** ·
Netlify.

## Démarrer

```bash
npm install
cp .env.example .env.local     # puis remplir les valeurs (voir ci-dessous)
npm run db:migrate             # applique les migrations sur Neon
npm run admin:create           # crée le compte Administrateur
npm run dev                    # http://localhost:3000 (le back-office est sous /admin)
```

### Variables d'environnement

Elles sont décrites dans [`.env.example`](.env.example) : Neon (`DATABASE_URL` avec pooler, `DATABASE_URL_UNPOOLED` pour
les migrations), Better Auth (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`), `CRON_SECRET`, Cloudinary, Web Push
(`VAPID_*`), e-mails (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` : compte SMTP pour le rapport du
dimanche, les invitations et « mot de passe oublié »). Ne jamais committer `.env.local`.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` / `build` / `start` | Serveur de développement, build, serveur de production |
| `npm run typecheck` | Typage (`tsc --noEmit`) |
| `npm run lint` | ESLint |
| `npm test` | Tests unitaires (règles métier pures) |
| `npm run test:db` | Tests d'intégration contre Neon, dans des transactions annulées (≈ 13 min). Trois tests de concurrence écrivent pour de vrai et ne tournent qu'avec `ALLOW_COMMIT_TESTS` |
| `npm run db:generate` / `db:migrate` / `db:studio` | Migrations Drizzle |
| `npm run admin:create` | Crée un compte Administrateur |
| `npm run seed:catalog` / `seed:preorder` | Données de test (catalogue, campagne de précommande) |

Netlify Free consomme des crédits à chaque mise en production : tester en local, ne déployer qu'en fin de lot ou pour
une démonstration.

## Structure

```
src/app/(client)/      site client (design « Torn »)
src/app/admin/         back-office (design ATELIER), PWA installable
src/app/api/           auth (Better Auth) et routes cron
src/db/schema/         schéma Drizzle ;  src/db/queries/  accès aux données
src/lib/rules/         règles métier pures, testées unitairement
drizzle/               migrations
public/sw.js           service worker (notifications push uniquement)
```

## Tâches planifiées (cron-job.org)

Les routes `/api/cron/*` n'acceptent que l'en-tête `Authorization: Bearer <CRON_SECRET>`.

| Route | Fréquence | Rôle |
| --- | --- | --- |
| `GET /api/cron/expire-orders` | toutes les heures, de 8 h à 23 h (fuseau `Africa/Porto-Novo`) | Enregistre le statut « Interrompue » des réservations expirées. Le stock disponible n'attend pas ce passage |
| `GET /api/cron/weekly-report` | dimanche à 20 h (fuseau `Africa/Porto-Novo`) ; un second passage à 21 h est sans risque | Envoie par e-mail le rapport de la semaine (lundi → dimanche) aux adresses de Paramètres › E-mail du rapport. Une semaine déjà envoyée n'est jamais renvoyée ; réponse 502 si l'envoi échoue |

## État d'avancement

| Domaine | État |
| --- | --- |
| Site client : catalogue, fiche produit, panier, commande, suivi, CGV | Fait |
| Précommandes (client et back-office), codes promo | Fait |
| Back-office : produits, stock, import Excel, commandes, paramètres | Fait |
| Installation du back-office (iOS / Android), alertes push (nouvelle commande, stock bas) | Fait, à valider sur de vrais téléphones |
| Cron des réservations expirées | Fait |
| Saisies hors plateforme, corrections financières et annulation d'une vente (Admin, Comptabilité) | Fait |
| Tableau de bord et rapports (export CSV pour Excel) | Fait |
| Rapport hebdomadaire par e-mail (SMTP), invitations d'équipe, mot de passe oublié | Fait ; en attente du compte SMTP (`SMTP_*`) |
| Paramètres : équipe, numéros bloqués, mots interdits, e-mail du rapport | Fait |
| CGV et mentions légales | Proposition rédigée ; identité légale de l'éditeur à fournir |
| Avis vérifiés (formulaire client, modération, fiche produit) | Fait |

*Ce tableau est mis à jour à chaque lot terminé.*
