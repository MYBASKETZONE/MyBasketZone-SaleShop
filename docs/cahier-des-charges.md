# Cahier des charges — Plateforme Mybasketzone (PWA) v2

Nov 17, 2026 · @Wesley

## 1. Contexte et objectifs

Mybasketzone se dote d'une application web progressive (PWA) qui centralise son catalogue de sneakers, ses stocks, ses précommandes et son suivi des ventes. Le paiement et la relation client restent sur WhatsApp. La réalisation s'étale sur 6 semaines.

**Situation actuelle.** Les produits sont diffusés à la main sur les statuts et discussions WhatsApp, les stories Instagram et TikTok. Résultat : aucune information produit centralisée, des pointures et stocks mis à jour difficilement, et un suivi des ventes manuel et peu fiable.

**Objectifs.**

- Un catalogue unique, consultable et installable sur iPhone comme sur Android, sans passer par un store.
- Un stock exact par modèle et par pointure, qui empêche de vendre deux fois la même paire.
- Des campagnes de précommande à quotas par pointure.
- Un suivi en temps réel du chiffre d'affaires, du bénéfice et des commandes.
- Objectif commercial : 100 commandes dans les 3 mois suivant le lancement.

Ce document remplace le cahier des charges initial. Il intègre la synthèse métier de novembre 2026 et les décisions prises depuis.

## 2. Décisions structurantes

Cinq décisions fixent le cadre. Tout le reste du document en découle.

| Décision | Ce qui est retenu | Raison |
| --- | --- | --- |
| Format de l'application | Une PWA unique (Next.js), installable sur l'écran d'accueil, pour les clients comme pour le personnel. Pas d'application native React Native. | Fonctionne sur iOS et Android sans App Store ni Play Store, une seule base de code, pas de frais de publication. |
| Paiement | Hors application, finalisé sur WhatsApp. | Choix du client. |
| Livraison | Hors application. Le client règle les frais directement avec une agence de livraison externe : ils n'entrent ni dans le chiffre d'affaires ni dans le bénéfice de Mybasketzone. L'application ne suit pas les colis. | Choix du client. |
| Identité du client | Pas de compte client. Le client est identifié par son numéro WhatsApp, vérifié par le message qu'il envoie lui-même avec sa référence de commande. | Zéro frais d'envoi (SMS, email, WhatsApp automatique), aucun frein à l'achat, et un faux numéro ne peut pas envoyer de message. |
| Montant de référence | Le message WhatsApp pré-rempli ne contient que la référence de commande, jamais le montant. Le montant qui fait foi est celui du tableau de bord. | Le client peut modifier un message avant de l'envoyer. |

**Contraintes iOS liées au choix PWA**, prises en compte dans la conception :

- Les notifications push ne fonctionnent sur iPhone que si la PWA est ajoutée à l'écran d'accueil (iOS 16.4 ou plus récent). Un écran d'aide « Ajouter à l'écran d'accueil » est donc prévu, surtout pour le personnel.
- Safari ne propose pas automatiquement l'installation : l'invitation est affichée par l'application elle-même.
- Safari peut effacer les données stockées par un site non installé après quelques jours d'inactivité. Le panier est donc enregistré côté serveur, et non seulement dans le navigateur.

## 3. Acteurs et rôles

Quatre profils utilisent l'application. Le client n'a pas de compte ; les trois rôles du personnel se connectent avec un email et un mot de passe.

| Profil | Connexion | Peut faire |
| --- | --- | --- |
| Client | Aucune. Identifié par son numéro WhatsApp et un lien de suivi unique par commande. | Consulter le catalogue, commander, suivre sa commande, confirmer la réception, donner un avis après livraison. |
| Administrateur | Email + mot de passe | Tout : produits, stocks, campagnes, codes promo, commandes, avis, utilisateurs du personnel, paramètres, statistiques. |
| Chargé du flow | Email + mot de passe | Traiter les commandes : vérifier le contact, valider le paiement, changer les statuts, libérer une paire, saisir les ventes conclues hors du site, pointer les arrivages de précommande. Consulter le stock. |
| Comptabilité | Email + mot de passe | Consulter le chiffre d'affaires, le bénéfice et les rapports. Saisir les ventes conclues directement sur WhatsApp, hors plateforme, et les corrections financières (section 6.6). |

## 4. Exigences fonctionnelles côté client

Le client consulte, commande et suit sa commande sans créer de compte.

**4.1 Catalogue**

- Consulter tous les produits de la boutique (pointures EU, prix en FCFA).
- Trier et filtrer par catégorie, marque, prix (croissant ou décroissant) et popularité.
- Rechercher un produit par nom ou par marque.
- Voir sur chaque fiche produit plusieurs photos sous différents angles et les pointures disponibles.
- Voir un message « Bientôt en rupture » quand il reste 2 paires ou moins d'une pointure.
- Voir « En cours de réservation, peut se libérer » quand toutes les paires restantes d'une pointure sont réservées mais pas encore payées.
- Voir les avis vérifiés et l'indication de taille (petit, normal, grand) sur chaque produit.

**4.2 Panier et commande**

- Ajouter des produits au panier. Le panier est conservé après fermeture de l'application.
- Appliquer un code promo pendant la commande, sur la paire de son choix parmi celles du panier.
- Passer commande via un formulaire court : prénom, nom, numéro WhatsApp, zone de livraison. 3 paires au maximum par commande, tous modèles confondus.
- À la validation, la ou les paires sont réservées 12 h et WhatsApp s'ouvre avec un message pré-rempli contenant la référence de commande (exemple : « Bonjour, je confirme ma commande MBZ-4821 »).

**4.3 Précommande**

- Voir les campagnes en cours, leur date de fin et les quotas restants par pointure.
- Réserver une paire selon le même parcours que la vente classique.
- Accepter les conditions de précommande avant de valider. Un éventuel échange à l'arrivage se règle au cas par cas avec l'équipe sur WhatsApp.

**4.4 Suivi de commande**

Chaque commande a une page de suivi accessible par un lien unique et impossible à deviner. Elle affiche :

- la référence, la date et les articles (photo, modèle, pointure, prix) ;
- le montant officiel : sous-total, remise, total à payer ;
- le statut, sous forme de frise ;
- tant que la commande n'est pas payée : l'heure d'expiration de la réservation et les instructions de paiement ;
- un bouton « Contacter sur WhatsApp » avec la référence déjà remplie ;
- un bouton « J'ai reçu ma commande » une fois le colis remis au livreur ;
- une fois la commande livrée : le formulaire d'avis.

Le numéro de téléphone y est masqué et l'adresse de livraison n'y figure pas.

**4.5 Avis**

- Donner un avis uniquement sur une commande livrée : une note de 1 à 5 et un commentaire par paire, avec l'indication de taille, plus une note et un commentaire sur la commande.
- Modifier son avis avec le même lien pendant 60 jours.

**4.6 Installation**

- Installer l'application sur l'écran d'accueil, avec un guide pas à pas pour iPhone.
- Parcourir le catalogue déjà consulté même avec une connexion faible ; commander nécessite une connexion.

## 5. Exigences fonctionnelles côté personnel

Le back-office est la même PWA, dans un espace réservé au personnel connecté.

**5.1 Produits et stock**

- Créer un produit : nom, marque, catégorie, photos, prix de vente, prix d'achat, pointures et quantité par pointure.
- Modifier, masquer ou supprimer un produit.
- Importer le stock existant depuis un fichier Excel.
- Consulter le stock : nombre de produits référencés, produits en rupture, quantité disponible, réservée et vendue par produit et par pointure.
- Recevoir une alerte quand une pointure descend à 2 paires ou moins.

**5.2 Commandes**

- Recevoir une notification push à chaque nouvelle commande.
- Retrouver une commande par sa référence ou par numéro de téléphone.
- Marquer « Contact vérifié » quand le message WhatsApp du client est reçu, et corriger le numéro si le client a écrit depuis un autre.
- Copier en un clic un message de réponse prêt à coller dans WhatsApp : montant, moyens de paiement, lien de suivi.
- Changer le statut d'une commande (section 6.2), y compris annuler une commande déjà payée en indiquant le montant remboursé (section 6.6).
- Libérer une paire réservée à tout moment.
- Saisir une vente conclue hors du site (WhatsApp, Instagram, boutique) pour que le stock, les statistiques et les avis restent justes. Cette saisie est aussi ouverte au rôle Comptabilité.
- Voir la liste des commandes « Remise au livreur » depuis plus de 3 jours, pour relancer.

**5.3 Précommandes**

- Créer une campagne : produits, prix spécial, dates de début et de fin, quota par pointure.
- Suivre les réservations et les paiements par pointure.
- Générer la liste d'achat fournisseur à partir des commandes payées.
- Pointer les paires reçues à l'arrivage et gérer les remises.

**5.4 Codes promo**

- Générer un code : montant fixe ou pourcentage, dates de validité, nombre d'utilisations maximum, produits concernés (tous par défaut).
- Autoriser exceptionnellement un code sur une campagne de précommande (case à cocher). Suivre les utilisations de chaque code : commandes concernées et total des remises accordées.

**5.5 Avis**

- Recevoir une notification à chaque nouvel avis.
- Publier ou rejeter les avis mis en attente par les filtres automatiques.
- Masquer un avis publié, avec un motif obligatoire.

**5.6 Statistiques et rapports**

- Tableau de bord : paires vendues, commandes en cours, finalisées, interrompues et annulées, chiffre d'affaires et bénéfice sur une période choisie.
- Rapport hebdomadaire envoyé par email chaque dimanche : nombre de ventes, chiffre d'affaires, bénéfice, commandes interrompues, annulations et remboursements, tendance par rapport à la semaine précédente.
- Le bénéfice = prix de vente − remise − prix d'achat, corrigé des remboursements (section 6.6). Les frais de livraison n'entrent pas dans le calcul : ils sont réglés entre le client et l'agence.

## 6. Règles métier

Toute paire commandée est réservée 12 h ; au-delà, sans paiement validé, elle retourne automatiquement en stock.

**6.1 Réservation et anti-abus**

| Règle | Valeur |
| --- | --- |
| Durée de réservation (vente classique et précommande) | 12 h réelles à partir de la validation de la commande, temps de réponse du personnel inclus |
| Heures de service du personnel | 8 h – 23 h, 7 jours sur 7, dimanche inclus |
| Fin d'une campagne de précommande | Plus de nouvelle réservation. Les réservations en cours expirent au plus tard à la fin de la campagne + 12 h de délai de grâce |
| Paires par commande | 3 au maximum, tous modèles confondus |
| Réservations actives par numéro | 2 au maximum |
| Commandes par appareil ou connexion | 3 au maximum sur 24 h |
| Numéro suspect | Signalé au personnel après 2 réservations expirées ; l'administrateur peut le bloquer |
| Libération manuelle | Le personnel peut libérer une paire à tout moment, par exemple quand aucun message WhatsApp n'est arrivé pendant les heures de service |

Le stock disponible est calculé en direct : stock − réservations encore valides − paires vendues. Deux clients ne peuvent jamais réserver la même dernière paire.

**6.2 Statuts de commande**

| Statut | Quand | Effet sur le stock |
| --- | --- | --- |
| En attente de paiement | Commande validée par le client | Paires réservées 12 h |
| Payée | Paiement validé par le personnel | Paires retirées du stock définitivement |
| Remise au livreur | Colis remis à l'agence par le personnel | Aucun |
| Livrée | Confirmée par le personnel ou par le client (« J'ai reçu ma commande ») | Aucun ; ouvre les avis |
| Interrompue | Réservation expirée ou abandon, avant paiement | Paires libérées |
| Annulée | Annulation après paiement, y compris un échange impossible | Paires remises en stock si elles sont récupérées ; chiffre d'affaires et bénéfice corrigés du remboursement (6.6) |
| Échange | Changement de pointure ou de modèle après accord sur WhatsApp, en vente classique comme en précommande | Ancienne paire remise en stock, nouvelle retirée ; un écart de prix corrige le chiffre d'affaires |

« Contact vérifié » n'est pas un statut mais un badge sur la commande en attente : il indique que le message WhatsApp du client a été reçu.

**6.3 Codes promo**

- Les codes sont générés uniquement par le personnel (rôle Administrateur), puis communiqués aux clients, par exemple sur WhatsApp ou les réseaux sociaux.
- Le client saisit le code pendant la commande et choisit la paire de son panier sur laquelle il s'applique. Un seul code et une seule paire remisée par commande.
- La remise porte sur le prix de cette paire uniquement et ne peut pas dépasser ce prix.
- Le serveur vérifie le code au moment de la commande : existence, dates de validité, utilisations restantes, produit éligible.
- L'utilisation est réservée avec la commande. Si la commande passe en « Interrompue », l'utilisation est rendue au code ; elle n'est définitivement consommée qu'au paiement.
- Non cumulables avec les prix de précommande, sauf autorisation explicite sur la campagne.

**6.4 Précommande**

- Les paires sont achetées au fournisseur au nombre exact des commandes payées. Un échange à l'arrivage n'est donc pas automatique : il se négocie avec le client sur WhatsApp, puis le résultat est enregistré dans l'application, en échange ou en annulation (6.6).

**6.5 Avis**

1. Le formulaire n'est accessible que par le lien de suivi d'une commande au statut « Livrée ».
2. À l'envoi, des filtres automatiques vérifient que l'avis n'existe pas déjà et que le texte ne contient ni lien, ni numéro de téléphone, ni mot de la liste noire.
3. Si tout est correct, l'avis est publié immédiatement avec le badge « Achat vérifié » (prénom, initiale du nom, date, pointure achetée).
4. Si un filtre se déclenche, l'avis passe en attente et un administrateur le publie ou le rejette.
5. Un administrateur peut masquer un avis publié en choisissant un motif : insulte, hors sujet ou donnée personnelle. Un avis négatif authentique n'est pas masqué.

**6.6 Annulations, échanges impossibles et remboursements**

Quand une commande déjà payée est annulée par le client, ou qu'un échange se révèle impossible, l'argent remboursé est retiré du chiffre d'affaires et du bénéfice.

1. Le personnel passe la commande en « Annulée » et saisit le motif (annulation par le client, échange impossible, autre) et le montant remboursé, de 0 au total payé.
2. Il indique si la paire est récupérée. Si oui, elle retourne en stock ; en précommande, elle devient un surplus disponible à la vente.
3. L'application enregistre un remboursement daté du jour de l'annulation, et corrige les chiffres comme suit.

| Cas | Chiffre d'affaires | Bénéfice |
| --- | --- | --- |
| Paire récupérée | − montant remboursé | − (montant remboursé − prix d'achat de la paire) |
| Paire non récupérée | − montant remboursé | − montant remboursé |

Exemple : une paire vendue 50 000 FCFA et achetée 30 000 FCFA rapporte 20 000 FCFA. Remboursée en totalité et récupérée, son bénéfice revient à 0. Remboursée mais non récupérée, elle laisse une perte de 30 000 FCFA.

Les rapports déjà envoyés ne changent pas : la correction apparaît dans la période de l'annulation, sur une ligne « Remboursements ».

**Saisies hors plateforme (Chargé du flow et Comptabilité)**

- **Vente hors plateforme** : produit, pointure, prix et numéro du client. Elle déduit le stock et compte dans le chiffre d'affaires et le bénéfice.
- **Correction financière** (Comptabilité) : un montant positif ou négatif et un motif obligatoire, sans effet sur le stock.
- Chaque saisie garde son auteur et sa date.
- Une vente saisie deux fois (même numéro, même produit, même jour) est signalée comme doublon probable avant validation.

## 7. Architecture et stack technique

Une seule application Next.js (front et back) sur une base PostgreSQL suffit largement au volume visé. Pas de microservices ni d'application native.

| Composant | Choix | Rôle |
| --- | --- | --- |
| Application | Next.js (App Router) en TypeScript | Pages client, back-office, API, rendu côté serveur pour la vitesse et le référencement |
| Couche PWA | Manifest + service worker (bibliothèque Serwist ou équivalent) | Installation sur l'écran d'accueil, mise en cache du catalogue, notifications push |
| Base de données | PostgreSQL sur Neon, ORM Drizzle | Produits, stocks, réservations, commandes, avis, statistiques |
| Authentification du personnel | Better Auth, 3 rôles | Connexion par email et mot de passe, droits par rôle |
| Images | Stockage objet avec redimensionnement (Cloudinary ou équivalent) | Photos produits légères sur mobile |
| Notifications push | Web Push standard (clés VAPID) | Alertes nouvelle commande, stock bas, nouvel avis |
| Emails | Service d'envoi transactionnel | Rapport du dimanche, alertes |
| Tâches planifiées | cron-job.org, qui appelle des routes API protégées par une clé secrète | Passage des réservations expirées en « Interrompue » (une fois par heure, de 8 h à 23 h), rapport du dimanche |
| Hébergement | Netlify Free pendant le développement ; hébergement de production à choisir avant le lancement | Domaine principal mybasketzone.com, redirection de mybasketzone.bj |

**Points techniques sensibles**

- La réservation passe par une seule requête qui ne réussit que s'il reste du stock (verrou en base de données). C'est ce qui empêche la double vente.
- Les réservations expirées cessent de compter dès l'heure d'expiration, sans attendre la tâche planifiée.
- Le panier est lié à un identifiant anonyme stocké dans un cookie posé par le serveur, pour résister au nettoyage automatique de Safari.
- Les références de commande et les liens de suivi sont générés de façon aléatoire, jamais en séquence.

**Points de vigilance sur la stack retenue**

- Netlify Free autorise l'usage commercial, mais fonctionne avec 300 crédits par mois ; chaque mise en production en consomme, et le site s'arrête quand ils sont épuisés. Pendant le développement : tester en local, et ne déployer en production qu'aux fins de lot ou pour les démonstrations. Le choix de l'hébergement de production (Netlify Free, Netlify Personal ou Vercel Pro) est à trancher avant la semaine 6.
- Neon Free : la base se met en veille après 5 minutes d'inactivité, et dépasser les 100 heures de calcul du mois la suspend jusqu'au mois suivant. Aucun ping pour la garder éveillée, et un cron limité à une exécution par heure pendant les heures de service.
- Le statut « Interrompue » est calculé à l'affichage à partir de l'heure d'expiration ; le cron ne fait que l'enregistrer pour les statistiques.
- Le catalogue et les fiches produits sont mis en cache et rafraîchis à chaque modification de produit ou de stock, pour que la plupart des visites ne réveillent pas la base.
- Connexion à Neon par le pilote serverless ou l'adresse avec pool de connexions ; base et fonctions dans la même région européenne.
- Sauvegardes : export quotidien de la base via GitHub Actions vers un stockage externe, l'offre gratuite de Neon ne gardant que 6 h d'historique.

## 8. Exigences non fonctionnelles

Les cibles reprennent celles du cahier initial, en ajoutant ce qu'impose un usage mobile en 4G.

| Exigence | Cible |
| --- | --- |
| Disponibilité | 90 % minimum (exigence du client) ; 99 % visé avec un hébergement managé |
| Temps de réponse des requêtes | 0,5 s en moyenne |
| Affichage sur mobile en 4G | Contenu principal affiché en moins de 2,5 s |
| Compatibilité | iPhone sous iOS 16.4 ou plus récent (Safari), Android sous Chrome récent, navigateurs de bureau récents |
| Montée en charge | Pics liés aux campagnes de précommande et aux publications TikTok absorbés sans double vente |
| Sécurité | HTTPS partout, mots de passe chiffrés, droits par rôle, limitation du nombre de requêtes, liens de suivi impossibles à deviner |
| Données personnelles | Collecte limitée au nécessaire (nom, numéro, zone), politique de confidentialité, conformité à la réglementation béninoise sur les données personnelles |
| Sauvegardes | Base de données sauvegardée chaque jour, restauration testée avant le lancement |
| Suivi des erreurs | Journal des erreurs et alertes en production |

## 9. Planning de réalisation sur 6 semaines

Cinq semaines de construction par lots, puis une semaine de recette et de lancement. Le projet a démarré le lundi 16 novembre 2026 ; la mise en ligne publique est prévue à la fin de la semaine 6, vers le 27 décembre 2026. Chaque lot s'appuie sur le précédent, dans l'ordre où l'activité en a besoin.

&#91;embedded content: planning sur 6 mois · 6 lots, 3 jalons\]

La précommande (semaine 4) est le lot le plus risqué : un retard s'absorbe sur la semaine 6, qui sert aussi de marge. La semaine 6 tombe pendant les fêtes de fin d'année : la disponibilité de l'équipe et du client pour la recette est à confirmer. Le client valide aux deux jalons intermédiaires avant que le lot suivant ne démarre.

**Réalisme du délai.** Six semaines pour ce périmètre, c'est serré : la synthèse de novembre prévoyait déjà 8 semaines pour un périmètre comparable, sans les avis vérifiés ni la gestion des remboursements. Plan de repli si le planning glisse : la mise en ligne de fin de semaine 6 se fait avec le catalogue, la vente classique et le back-office ; la précommande, les avis et le rapport du dimanche suivent dans les 2 semaines d'après.

## 10. Hors périmètre et points à valider

**Hors périmètre de cette version**

- Paiement en ligne : le paiement reste sur WhatsApp.
- Suivi de livraison : géré par l'agence externe.
- Application native publiée sur l'App Store ou le Play Store.
- Compte client avec connexion.
- Messages WhatsApp automatiques via l'API WhatsApp Business (vérification automatique du contact, notifications au client). Prévu pour une version suivante.

**Décisions validées le 17 novembre 2026**

- Les 3 paires maximum s'entendent par commande, tous modèles confondus.
- Frais de livraison : réglés entre le client et l'agence, hors chiffre d'affaires et bénéfice de Mybasketzone.
- Délai de grâce après la fin d'une campagne de précommande : 12 h.
- Rôle Comptabilité : consultation, plus saisie des ventes conclues hors plateforme et des corrections financières.
- Date de démarrage du projet : lundi 16 novembre 2026.
- Échanges en précommande : réglés au cas par cas avec le client sur WhatsApp.

**Points restant à valider**

- [ ] Hébergement de production à choisir avant la semaine 6 : Netlify Free, Netlify Personal ou Vercel Pro (section 7).
- [ ] Remboursements comptés à la date de l'annulation, sans modifier les rapports déjà envoyés (section 6.6).
- [ ] Rédaction des CGV : annulation, remboursement et conditions de précommande.
- [ ] Codes promo : limiter à une utilisation par numéro WhatsApp et par code ?
