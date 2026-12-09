# Décisions — Mybasketzone

Ce fichier complète `cahier-des-charges.md` (CdC v2 du 17 nov. 2026).
**En cas de conflit, ce fichier prévaut.** Sources : réunion du 22 nov. 2026 (Wesley, Andy ATOHOUN)
et revue de la maquette ATELIER (20 → 22 nov. 2026).

Chaque décision indique l'écran de maquette du back-office qui la montre (`docs/design/back-office/…`).
Le site client suit la maquette « Torn » V2 (`docs/design/client/`).

---

## 1. Livraison

- **Plus de zones de livraison dans l'application.** La livraison (zone, adresse, frais, agence) se
  règle à la main, en conversation WhatsApp avec le client. Le back-office n'a ni section ni paramètre
  « zones ».
- Les frais de livraison restent hors du chiffre d'affaires et du bénéfice (CdC §2).
- **Formulaire de commande client : pas de champ « zone de livraison »** (décision de Wesley, 22 nov.).
  Le client saisit prénom, nom et numéro WhatsApp ; tout ce qui concerne la livraison se règle avec le
  personnel sur WhatsApp. La maquette client est à jour (`docs/design/client/…/V2Commande`, `D2Commande`).

## 2. Produits et pointures

- **Pointures de 36 à 50, par demi-pointure** (36, 36,5, 37 … 50). Pour chaque paire, le personnel
  **coche les pointures proposées**, puis saisit la quantité de chacune. Il n'y a pas de grille fixe.
  → `desktop/Produits.dc.html`, `mobile/Produits.dc.html`
- Les pointures s'affichent **toujours triées numériquement** (40, 40,5, 41…), avec une virgule
  décimale à l'écran (`40,5`). Stockage conseillé : décimal ou entier ×10 (405), jamais du texte trié
  alphabétiquement.
- **Prix de revient** = prix d'achat + frais annexes du produit (lignes libres : transport fournisseur,
  acheminement au Bénin, frais de boutique…). La fiche affiche le prix de revient et le taux de marge.
  → `desktop/Produits.dc.html`
- **Dupliquer un produit** pour créer un autre coloris (photos et pointures à refaire).
- **Masquer** un produit = invisible côté client, toujours compté dans le back-office.
- « Produits référencés » = toutes les fiches du back-office, **quelle que soit leur visibilité ou leur
  stock**.

## 3. Stock

- L'écran Stock montre une matrice produit × pointure ; **les colonnes suivent les pointures réellement
  proposées**. → `desktop/Stock.dc.html`, `mobile/Stock.dc.html`
- La tuile « Stock bas » compte les **cases produit × pointure** à 1 ou 2 paires restantes, et non le
  total de paires. Les ruptures comptent les cases à 0.
- Seuil de stock bas : 2 paires (configurable dans Paramètres).
- Décision du 22 nov. : on garde ce comptage et l'écran tel quel, sans clarification supplémentaire.

## 4. Commandes

- Le panier bloque à **3 paires**, tous modèles confondus (confirmé en réunion).
- « Contact vérifié » est un badge, pas un statut (CdC §6.2). Le personnel vérifie que le numéro qui
  écrit sur WhatsApp correspond à celui du formulaire, et peut le corriger.
- Un compte à rebours de réservation reste visible tant que la commande n'est pas payée.
- **Historique d'une commande : ordre chronologique conservé** (question soulevée en réunion,
  laissée telle quelle).
- Statuts, annulation après paiement et échange : selon CdC §6.2 et §6.6, avec le panneau d'annulation
  (motif, montant remboursé, paire récupérée ou non) et le panneau d'échange.
  → `desktop/Commande.dc.html`
- Les durées et limites anti-abus du CdC §6.1 (12 h, 2 réservations actives par numéro, 3 commandes
  par appareil sur 24 h, numéro suspect après 2 expirations, seuil de stock bas) sont des **valeurs
  modifiables dans Paramètres**, pas des constantes dans le code.

## 5. Saisies hors plateforme

- Vente hors plateforme : canal (WhatsApp, Instagram, Boutique), produit, pointure, prix encaissé,
  numéro du client. → `desktop/Saisies.dc.html`, `mobile/Saisie.dc.html`
- **Frais supplémentaires sur une vente** (ajouté le 22 nov.) : 0 à n lignes « libellé + montant »
  (ex. livraison offerte, emballage).
  - Ils sont **payés par la boutique** : ils **réduisent uniquement le bénéfice**.
  - Le montant encaissé et le chiffre d'affaires ne changent pas.
  - Bénéfice de la vente = prix encaissé − prix de revient − somme des frais.
  - Le journal des saisies mentionne les frais.
- Doublon probable (même numéro, même produit, même jour) signalé avant validation (CdC §6.6).
- Correction financière (Comptabilité) : montant ± et motif obligatoire, sans effet sur le stock.
  Une saisie ne se supprime pas : on la compense par une correction inverse.
- Sur mobile, le bouton + de la tab bar ouvre l'écran Nouvelle vente.

## 6. Précommandes

- **Pas de « Me prévenir »** : ni inscription, ni liste d'abonnés, ni export de numéros. Les campagnes
  sont annoncées par un lien publié sur une **chaîne WhatsApp** de la boutique.
  (L'automatisation par n8n ou l'API WhatsApp Business demande un VPS ou un abonnement payant : hors
  périmètre.)
- Création de campagne en 5 étapes : Produits → Frais → Dates → Quotas → Options.
  → `desktop/Precommandes.dc.html`, `mobile/Precommandes.dc.html`
  - Produits : **rechercher un modèle du catalogue** *ou* **créer un nouveau modèle** qui n'est pas en
    stock (cas courant en précommande).
  - Quotas : mêmes pointures 36 → 50 par demi-pointure, cochées par modèle, avec un quota pour chacune.
    On ne peut pas continuer si une pointure cochée n'a pas de quota.
- « Réservées » = commandes en attente de paiement ; « payées » = quotas réellement consommés.

## 7. Codes promo

- **1 utilisation par numéro WhatsApp et par code : activé par défaut** (validé le 22 nov.). Cela
  limite l'abus par le personnel au profit de proches. L'Administrateur peut le décocher pour un code
  multi-usage voulu. La limite apparaît dans le détail du code.
  → `desktop/CodesPromo.dc.html`, `mobile/CodesPromo.dc.html`
- Le reste suit le CdC §6.3 (montant fixe ou pourcentage, dates, plafond d'utilisations, produits
  concernés, autorisation exceptionnelle sur une précommande).

## 8. Avis

- **Rejeté** ≠ **masqué** :
  - *rejeté* : un avis mis en attente par les filtres, que l'Administrateur refuse. Il n'a jamais
    été publié.
  - *masqué* : un avis publié, retiré ensuite avec un motif obligatoire (insulte, hors sujet,
    donnée personnelle).
- Mots interdits de départ : `arnaque`, `escroc`, `faux`, `contrefaçon`. La liste est modifiable dans
  Paramètres.
- Un avis négatif authentique n'est pas masqué (CdC §6.5).

## 9. Tableau de bord et rapports

- **Pas de grand graphe CA / bénéfice jour par jour sur le tableau de bord.** Il est dans **Rapports**.
  Le tableau de bord garde des tuiles de chiffres avec de petites courbes.
  → `desktop/Dashboard.dc.html`, `desktop/Rapports.dc.html`
- Périodes : Aujourd'hui, 7 jours, 30 jours, **Personnalisée (du … au …)**. La période personnalisée
  doit fonctionner (bug relevé en réunion, corrigé dans la maquette). La variation se compare aux jours
  qui précèdent, sur une durée égale.
- Graphes de Rapports sans bordures. Export Excel des rapports.
- Bénéfice = prix de vente − remise − **prix de revient**, corrigé des remboursements (CdC §6.6) et
  des frais supplémentaires des saisies hors plateforme.
- Remboursement : compté à la date de l'annulation, sur une ligne « Remboursements » ; les rapports
  déjà envoyés ne changent pas (appliqué dans la maquette, voir points ouverts).

## 10. Rôles, navigation, interface

- 3 rôles du personnel : Administrateur, Chargé du flow, Comptabilité (CdC §3). Ce qu'un rôle ne peut
  pas faire est **masqué**, jamais grisé.
- Mobile : tab bar **Accueil / Commandes / Stock / Plus** et bouton + « Nouvelle vente ». Les écrans
  ouverts depuis « Plus » (Rapports, Produits, Codes promo…) **gardent la même tab bar**, avec un bouton
  retour vers Plus.
- Thème clair (« papier ») et sombre (« Encre »). Palette de la maquette conservée **pour l'instant** :
  Andy a des réserves sur les couleurs, un ajustement reste possible plus tard.

## 11. Site client (maquette « Torn » V2)

Source : brief de mise à jour de la maquette (21 nov. 2026) et échanges avec Wesley.
→ `docs/design/client/`

- **Site purement web** : pas d'installation, pas de mode hors ligne, pas d'invitation « Installer l'app »
  côté client.
- **Palette V2.1 imposée** : primaire `#243734`, fond `#F5F5F5`, texte `#000000`, texte secondaire
  `#5A5A5A`, menu mobile `#111827`, et les jetons dérivés de `docs/design/client/styles/`. Aucune autre
  couleur côté client.
- **Chaque coloris est un produit distinct** (ex. Samba OG blanche et Samba OG rose = deux fiches, deux
  prix). Pas de sélecteur de couleur : un bloc « Autres coloris » renvoie vers les fiches sœurs.
- **Une précommande et des paires en stock ne peuvent pas être dans la même commande.** Le panier
  l'explique et propose « Commander d'abord la précommande » ou « Retirer ». Plusieurs modèles d'une
  même campagne peuvent être commandés ensemble (3 paires max).
- Bouton WhatsApp : fond primaire, pictogramme officiel en `#25D366`.

### Site client : réalisation (30 nov.)

Choix faits en codant, **par défaut** (à corriger ici si Wesley en décide autrement) :

- **Adresses** (en français) : `/` accueil, `/catalogue` (filtres dans l'adresse : `categorie`, `marque`, `min`, `max`,
  `pointure`, `dispo`, `tri`, `q`), `/produit/[slug]`, `/panier`, `/commande`, `/confirmation/[lien]`,
  `/suivi` (lien perdu) et `/suivi/[lien]`.
- **Catalogue en cache, réservations en direct** : le catalogue et les fiches sont mis en cache (étiquette
  `catalog`, règle 9) ; les paires réservées se lisent à chaque affichage, une réservation expirée cesse donc de
  compter dès son heure. Le paiement d'une commande (qui change `sold`) devra appeler `invalidateCatalog()`.
- **Étiquettes des cartes** (une seule, par priorité) : *Épuisée* (rien de disponible, rien de réservé) >
  *Réservée* (tout est réservé, peut se libérer) > *Plus que N* (N paires au total, N ≤ seuil de stock bas) >
  *Nouveau* (produit ajouté depuis moins de 14 jours). Les produits épuisés restent visibles (« Masquer » reste
  la décision du personnel). *Précommande* viendra avec les précommandes.
- **Autres coloris** = fiches liées par la même fiche d'origine (duplication d'un produit depuis le back-office).
- **Panier** : cookie `mbz-cart` (httpOnly, 1 an, seul le hash est en base), 3 paires au maximum, ajout verrouillé
  (jamais plus de 3). Il ne réserve rien. Cookie `mbz-device` = identifiant d'appareil de la limite « 3 commandes
  / 24 h ». L'adresse IP n'est jamais stockée en clair (empreinte).
- **Numéro WhatsApp du client** : indicatif +229 fixe ; 10 chiffres commençant par `01` (nouvelle numérotation).
  Un numéro à 8 chiffres est refusé avec un message, pas converti.
- **Numéro WhatsApp de la boutique** : colonne `settings.shop_whatsapp_e164` (à saisir dans Paramètres, écran à
  venir) ; à défaut la variable `SHOP_WHATSAPP_E164`. Sans numéro, les boutons WhatsApp sont masqués.
- **Pied de page** : seuls les liens qui existent sont affichés. Instagram, TikTok, Guide des tailles, CGV et
  Confidentialité n'y sont pas tant que leurs adresses ou pages n'existent pas (CGV : point ouvert).
- **Suivi** : au-delà de « en attente de paiement », la maquette ne dessine rien ; la même frise (Commande
  validée → Paiement → Remise au livreur → Livrée) est prolongée. « J'ai reçu ma commande » devient actif une fois
  la commande remise au livreur (`delivered_by` reste vide). Une réservation expirée s'affiche « Interrompue » dès
  son heure, sans attendre le cron ; « Recommencer les mêmes paires » les remet dans le panier si elles sont libres.
### Commandes, back-office : réalisation (1er déc.)

Écran `/admin/orders` (liste + détail ; sur mobile, la liste puis le détail en plein écran). Choix par défaut :

- **Paiement validé** : en une transaction, les paires deviennent vendues (`sold` + 1, `order_items` → vendue),
  le journal reçoit une écriture « vente » (chiffre d'affaires = total payé ; bénéfice = total − prix de revient)
  et le catalogue public est invalidé. Aucune double comptabilisation : un second clic est refusé.
- **Paiement tardif** : si la réservation a expiré (même avant que le cron l'ait enregistrée « Interrompue »), le
  paiement n'est accepté que si les paires sont **encore libres** ; sinon il est refusé et il faut rembourser ou
  proposer un échange. Une libération faite à la main ne se « paie » pas : le client doit recommander.
- **Libérer une paire** : une paire d'une commande en attente retourne en stock ; les montants de la commande sont
  recalculés. La dernière paire libérée interrompt la commande (motif « manuel »).
- **Annulation après paiement** (statuts Payée, Remise au livreur, Livrée) : motif (client, échange impossible,
  autre + précision), montant remboursé de 0 au total payé, paires récupérées une par une. Écriture « remboursement »
  datée d'aujourd'hui : chiffre d'affaires − remboursement ; bénéfice − remboursement + prix de revient des paires
  récupérées (qui retournent en stock). Les rapports déjà envoyés ne changent pas.
- **« Contact vérifié »** : badge activable/désactivable sur une commande en attente, avec l'auteur ; le numéro se
  corrige depuis la fiche client (l'ancien reste dans l'historique).
- **Droits** : traiter une commande = `orders.process` (Administrateur et Chargé du flow), annuler = `orders.cancel` ;
  prix de revient, marge et bénéfice ne sont affichés qu'à l'Administrateur.
- **Message de réponse** : le texte des moyens de paiement vient de Paramètres > Boutique ; tant qu'il est vide, le
  message porte la mention « [à compléter dans Paramètres] ».

### Kanban, précommande, Paramètres, notifications (1er déc.)

- **Vue Kanban** (écran Commandes, bascule Liste / Kanban, à partir de 900 px : la maquette mobile n'en a pas) : colonnes
  En attente · Payées · Précommande en cours · Remise au livreur · Livrées. Les commandes interrompues ou annulées n'y
  figurent pas (elles restent dans la liste, filtre « Clôturées »). Une précommande **payée** est dans « Précommande en
  cours » tant qu'elle n'est pas remise au livreur. Un clic sur une carte ouvre la commande dans la vue Liste.
- **Badge et filtre « Précommande »** : une commande est une précommande si l'une de ses paires vient d'un quota. Le
  filtre garde celles qui ne sont ni livrées, ni annulées, ni interrompues.
- **Paramètres** (Administrateur, droit `settings.manage`) : sections **Boutique** (numéro WhatsApp, moyens de paiement) et
  **Règles de réservation** (durée, paires par numéro, commandes par appareil / 24 h, expirations avant signalement,
  seuil de stock bas). Équipe, numéros bloqués, mots interdits et e-mail du rapport viendront avec leurs fonctions.
  Le texte des moyens de paiement est repris tel quel dans le message de réponse WhatsApp. Le journal d'audit garde
  qu'il a changé, jamais son contenu (il peut contenir un numéro de compte). Le minuteur « orange sous 1 h », le délai
  de grâce de précommande et le nombre de paires par commande (3) de la maquette ne sont pas des réglages : ce sont
  des constantes du code.
- **Notifications de nouvelle commande** : Web Push (clés VAPID `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
  à recopier dans Netlify), envoyées après la réponse au client (`after`) à l'Administrateur et au Chargé du flow ; un
  échec d'envoi n'empêche jamais la commande. Contenu : référence, nombre de paires, montant, sans nom ni numéro (écran de
  verrouillage). Activation depuis « Installer l'app et les notifications » ; un appareil qui change de compte est
  rattaché au dernier connecté. Service worker minimal `public/sw.js` (notifications seulement, pas de cache hors
  ligne). Nouvelle dépendance : `web-push`. Les alertes « stock bas » et « nouvel avis » et les préférences par type
  de la maquette viendront avec leurs événements ; les notifications ne marchent que sur HTTPS (ou localhost) et, sur
  iPhone, que si l'app est ajoutée à l'écran d'accueil.

### Échange (1er déc.)

Panneau « Échange… » du détail d'une commande payée (statuts Payée, Remise au livreur, Livrée ; droit `orders.exchange`,
donc Administrateur et Chargé du flow). Choix par défaut, à corriger si besoin :

- **Déroulé** : paire rendue (parmi les paires vendues) → modèle et pointure de la nouvelle paire (produits visibles,
  stock disponible en direct) → récapitulatif avec l'écart de prix et les deux mouvements de stock. En une transaction :
  l'ancienne paire passe « échangée » et retourne en stock, la nouvelle est vendue (ligne liée à l'ancienne), les deux
  pointures sont verrouillées dans l'ordre des ids. Une paire issue d'un échange peut être échangée à son tour.
- **Écart de prix** = prix actuel de la nouvelle paire − ce que le client avait payé pour l'ancienne. Positif : le client
  règle l'écart sur WhatsApp ; négatif : à lui rembourser. Écriture « ajustement d'échange » au journal : chiffre
  d'affaires + écart ; bénéfice + écart − (revient de la nouvelle − revient de l'ancienne). Aucune écriture si les deux
  sont nuls.
- **Total de la commande** : il suit l'échange (sous-total, remise et total bougent de l'écart), pour rester égal à ce
  que le client a payé ; le plafond d'un remboursement ultérieur est donc le nouveau total. L'écran affiche « Total payé »
  et « Dont écart d'échange ».
- **Remise** : elle suit la nouvelle paire (décision du 4 déc., voir « Codes promo »).
- **Pas de statut « Échange »** : le statut de la commande ne change pas (le schéma n'a pas cette valeur) ; la commande
  porte un badge « Échange enregistré » et l'historique garde la ligne. La maquette dessine aussi une étape « Échange »
  dans la frise : non reprise.
- **Précommandes** : une paire de précommande ne s'échange pas ici (CdC §6.4 : au cas par cas, puis annulation).
- **« Échange impossible → annuler »** ouvre le panneau d'annulation avec le motif « échange impossible ».
- **Affichage** : le panneau s'ouvre en ligne dans le détail, comme celui d'annulation, et non en tiroir fixe comme sur la
  maquette. Les deux panneaux sont à passer en tiroir ensemble si on veut coller à la maquette.
- Côté client, la page de suivi ne montre plus la paire échangée.

- **Pas encore faits côté client** : code promo dans le panier, précommandes, avis (note et indication de taille sur les
  fiches), recherche plein écran, Guide des tailles, CGV, Confidentialité, 404 personnalisée, QR code de la
  confirmation desktop.

### Précommandes : fondations (1er déc.)

Fait : règles pures (`src/lib/rules/preorder.ts`) et couche base de données (`src/db/queries/preorders.ts`), testées.
Pas encore d'écran, de réservation de quota ni de paiement de paire en précommande.

- **Phase d'une campagne** calculée à l'instant T, jamais stockée : brouillon · à venir · en cours · délai de grâce
  (fin + 12 h, plus aucune nouvelle réservation) · terminée · clôturée. La clôture manuelle (`closed`) est définitive.
- **Expiration d'une réservation de précommande** = la durée habituelle, sans jamais dépasser fin de campagne + 12 h.
- **Quota restant** d'une pointure = quota − réservées (commandes en attente non expirées) − payées. Une réservation
  expirée cesse de compter dès son heure, comme pour le stock (règle 4).
- **Liste d'achat fournisseur** : uniquement les paires payées, une ligne par modèle, une colonne par pointure.
- **Création** : toujours en brouillon (invisible côté client) ; publier ≠ créer ; publier puis clôturer, jamais de retour
  en arrière. Les modèles sont des produits existants non archivés ; « Nouveau modèle pour cette précommande » (fiche
  masquée, sans stock) viendra avec l'assistant en 5 étapes. Chaque création, publication et clôture va au journal d'audit.
- **Arrivage** (maquette) : égal → les commandes passent « Arrivée en boutique » ; surplus → stock normal au prix du catalogue (décision du 2 déc.) ; manquant →
  clients à contacter sur WhatsApp, puis échange ou annulation depuis la commande.

Reste à faire : voir « Précommandes : réservation, paiement, arrivage, côté client » plus bas.

### Précommandes : écran et statuts (2 déc.)

- **Deux statuts de commande ajoutés** (migration 0007) : « Commandée chez le fournisseur » puis « Arrivée en boutique ».
  Parcours d'une précommande : payée → commandée chez le fournisseur → arrivée en boutique → remise au livreur → livrée.
  Pas de raccourci : une précommande payée ne peut pas être remise au livreur, une vente en stock n'a pas ces deux étapes.
  Chaque passage garde son auteur et sa date (historique + colonnes `supplier_ordered_at`, `arrived_at`). La frise du
  suivi client et celle du back-office passent de 4 à 6 étapes pour une précommande. L'annulation et le remboursement
  restent possibles à tous ces statuts ; l'échange ne l'est pas pour une paire de précommande.
- **Écran Précommandes** (`/admin/preorders`) : liste en trois onglets (en cours, brouillons, terminées), détail d'une
  campagne (Suivi : payées, réservées, restantes, CA prévu, barres par pointure ; Liste d'achat avec export CSV ;
  Annonce à copier), publication et clôture réservées à l'Administrateur. Le Chargé du flow voit les campagnes sans
  voir le prix de revient ni créer ou publier. Onglet « Arrivage » : pas encore construit (reste à trancher : l'arrivage partiel, point ouvert).
- **Assistant de création en 5 étapes** (Produits → Frais → Dates → Quotas → Options) ; on ne continue pas sans nom, sans
  modèle avec prix valides, sans dates cohérentes, ni sans quota (≥ 1) pour chaque pointure cochée. La campagne est créée
  en **brouillon**. Dates saisies en heure du Bénin (UTC+1).
- **Frais de campagne** : table dédiée `preorder_campaign_fees` (communs à tous les modèles de la campagne), et non
  `cost_lines` : les frais d'un produit servent à sa vente normale et ne doivent pas bouger parce qu'une campagne existe.
- **Nouveau modèle** : fiche produit masquée, sans stock ni photo, avec marque, **catégorie**, prix du catalogue (celui
  qui est barré à côté du prix de précommande) et prix d'achat ; les photos s'ajoutent ensuite depuis Produits.
- **Codes promo** : case « autoriser » enregistrée sur la campagne ; elle prendra effet avec les codes promo.
- **Conditions de précommande** : le champ existe en base mais l'assistant n'en saisit pas (le texte est défini dans les
  CGV, selon la maquette).
- **Lien d'annonce** : `/precommande/[adresse]`, qui n'existera qu'avec le côté client.

### Précommandes : réservation, paiement, arrivage, côté client (2 déc.)

- **Réservation contre un quota** (`reserveQuotaPairsInTx`) : mêmes garanties que le stock. Verrou des quotas dans l'ordre
  des ids, paires restantes calculées après le verrou (quota − payées − réservées non expirées), puis insertion
  conditionnelle de chaque paire. Une commande ne porte que sur **une campagne** ; campagne non ouverte (brouillon, à
  venir, terminée, clôturée) = indisponible. Expiration = durée habituelle, plafonnée à fin de campagne + 12 h. Les limites
  anti-abus comptent les paires de précommande.
- **Paiement** : consomme le quota (pas de ligne `product_sizes`) et inscrit la vente au journal, revient compris
  (achat de la campagne + frais de la campagne). Un paiement tardif est refusé si le quota a été repris.
- **Annulation après paiement** d'une paire de précommande :
  - avant « Commandée chez le fournisseur » : rien n'a été acheté, le **prix de revient revient toujours** (aucune perte) et
    le quota se libère ;
  - ensuite, c'est le choix du personnel (« récupérée » ou non) ; une paire récupérée **déjà en boutique** (pointée à
    l'arrivage, ou commande « Arrivée » et suivantes) devient du **stock normal** (mouvement « arrivage ») ; une paire
    récupérée **pas encore arrivée** libère son quota et reviendra comme surplus au pointage.
- **« Commande fournisseur passée »** (onglet Liste d'achat, droit `preorders.receive`) : passe toutes les commandes payées de la
  campagne « Commandée chez le fournisseur », seulement quand la campagne est terminée (fin + 12 h de grâce) ou clôturée.
- **Pointage de l'arrivage** (onglet Arrivage) : par pointure, les paires reçues servent d'abord les commandes **payées depuis le
  plus longtemps** ; une commande passe « Arrivée en boutique » quand **toutes** ses paires sont arrivées ; les paires en trop
  entrent en **stock normal au prix du catalogue** (la pointure est créée si besoin ; une fiche masquée le reste) ; les
  commandes pas (ou partiellement) servies restent « Commandée chez le fournisseur » (client à contacter, échange ou
  annulation). Plusieurs pointages successifs sont possibles : une paire déjà pointée (`order_items.received_at`) n'est
  jamais recomptée.
- **Côté client** : `/precommandes` (campagnes en cours et à venir ; vide : renvoi vers la chaîne WhatsApp, pas de « Me
  prévenir »), `/precommande/[adresse]` (prix de précommande avec le prix du catalogue barré, pointures avec « Plus que N »
  sous 3 paires, « Complet » ; un brouillon n'existe pas pour le client). Le panier peut contenir précommande et stock
  (3 paires au total) ; **la commande se fait par lot** : stock, ou une campagne. Un panier mixte explique la règle et propose
  « Commander d'abord la précommande » / « Commander les paires en stock » ; le lot commandé quitte le panier, le reste est
  conservé. La commande d'une précommande exige l'acceptation des conditions (rappel court ; texte complet dans les CGV,
  page à venir). « Recommencer les mêmes paires » remet aussi une précommande dans le panier si la campagne est ouverte.
- **Pas encore fait** : codes promo sur précommande (case déjà enregistrée sur la campagne), photos d'un nouveau modèle
  depuis l'assistant, message WhatsApp de confirmation spécifique à la précommande, page CGV.

### Connexion sur Netlify (3 déc.)

En plus de `BETTER_AUTH_URL`, chaque déploiement Netlify accepte comme origines de connexion **ses propres adresses
exactes** (`URL`, `DEPLOY_URL`, `DEPLOY_PRIME_URL`, lues au build) : les aperçus permettent ainsi de se connecter.
Aucun joker sur `netlify.app`. Ces aperçus utilisent la même base que la production tant qu'on n'en a pas une seconde.

### Codes promo, photos, messages de précommande, CGV (4 déc.)

- **Numéro WhatsApp de la boutique** : +229 01 56 68 57 67 (enregistré dans Paramètres).
- **Codes promo** (CdC §6.3, §7) : Administrateur seulement (`promo.manage`). Montant fixe (≥ 500 FCFA) ou pourcentage
  (1 à 90 %), dates de début et de fin (jours du Bénin, fin incluse), nombre d'utilisations obligatoire, produits au choix,
  « 1 utilisation par numéro » activé par défaut. On désactive un code, on ne le supprime pas.
  - Une seule paire remisée par commande ; sans choix du client, la plus avantageuse. Pourcentage arrondi au franc, remise
    plafonnée au prix de la paire.
  - **Précommande : double autorisation** (le code ET la campagne).
  - Vérifié sous verrou à la commande ; un code devenu invalide fait **refuser** la commande avec son motif (jamais une
    commande au plein tarif sans le dire). Utilisations = consommées + réservées par des commandes non expirées. Libérer la
    paire remisée rend l'utilisation. Un paiement tardif reprend l'utilisation.
  - **Échange : la remise suit la nouvelle paire** (Wesley, 4 déc.). Le même code s'applique au nouveau prix (pourcentage
    recalculé ; montant fixe conservé sans dépasser le prix), l'utilisation du code est rattachée à la nouvelle paire,
    l'écart se calcule après remise. Dates et plafond non revérifiés.
  - **Code limité à des produits, échange vers un modèle non visé** (Wesley, 4 déc.) : aucune remise sur la nouvelle paire ;
    l'utilisation est **rendue** au code et reste utilisable par le client pour un prochain achat, dans les dates du code.
- **Nouveau modèle de l'assistant** : jusqu'à 6 photos envoyées depuis l'assistant ; la première sert de vignette.
- **Messages de précommande** (proposition) : la confirmation du client cite la campagne, les paires et « la paire arrive
  après la fin de la campagne (date) » ; la réponse de l'équipe annonce la commande fournisseur ; sur une commande
  « Arrivée en boutique », un message « Bonne nouvelle » prêt à copier ou à ouvrir dans WhatsApp.
- **CGV** (`/cgv`) : version **provisoire**, bandeau visible. Les passages « à valider » sont des propositions de Claude
  (annulation, échange 48 h, remboursement 7 jours, précommande après commande fournisseur, données). Mentions légales à
  compléter (raison sociale, adresse, RCCM, IFU). Retirer `DRAFT` dans la page une fois validé.

### Logos (5 déc.)

- **Site client** : `public/assets/my_basket_zone_logo.png` (noir ; blanc sur fond sombre : pied de page, menu).
- **Back-office** : `public/assets/Logo_Vert_MBZ.png` (barre latérale, barre mobile) ; en thème Encre, version aux
  traits noirs éclaircis. Remplace l'étoile et le texte des maquettes.
- **Page de connexion** : elle garde l'étoile et le texte de la maquette (le logo vert y était flou), jusqu'à ce qu'une
  version HD soit fournie ; la grande étoile en filigrane de son volet sombre est retirée (Wesley, 5 déc.).
- Variantes et icônes (onglet = `src/app/icon.png`, le logo noir entier à fond transparent, site et back-office ; écran
  d'accueil = logo entier ; icône des notifications) générées
  par `scripts/make-logos.py` sans toucher aux originaux. **Une version HD du logo vert est à fournir** (261 × 177 : flou
  au-delà de 180 px, et trop petit pour les icônes de la PWA).

### Quantité par pointure (5 déc.)

- **Fiche produit et campagne** : après la pointure, un sélecteur « − N + » (1 à 3, dans la limite du disponible ou du quota).
- **Panier** : les paires identiques sont réunies sur une ligne « × N » (prix total et « N × prix »), quantité modifiable ;
  la corbeille retire toute la ligne ; si le disponible a baissé, « Garder N paires ». Toujours 3 paires au maximum par
  commande. Confirmation, suivi et messages WhatsApp regroupent de la même façon.
- **En base et au back-office, une paire reste une ligne** : une remise, un échange, une libération ou un arrivage portent
  sur une paire précise.

---

### Affichage optimiste (5 déc.)
- Panier : quantité, retrait, prix, total, pastille de l'en-tête et choix de la paire remisée s'affichent dès le clic ;
  le serveur confirme ensuite et son état remplace le provisoire (retour arrière avec le motif s'il refuse).
  « Passer commande » reste inactif tant qu'une modification n'est pas enregistrée.
- Même principe pour « Ajouter au panier » (stock et précommande) et le repère « Contact vérifié » du back-office.
- **Jamais** d'affichage anticipé pour ce qui touche à l'argent ou au stock (paiement, annulation, échange,
  arrivage, réservation, application d'un code promo) : on attend la réponse du serveur.

### Codes promo : annulation après paiement et écran (9 déc.)
- **Commande payée avec un code puis annulée** (Wesley) : l'utilisation **reste consommée** (elle compte dans le plafond
  et dans « une utilisation par numéro »). La remise sort des totaux « Remises accordées », la vente n'ayant plus lieu.
- Une réservation expirée s'affiche « Rendue » dès son heure, sans attendre l'enregistrement de l'interruption.
- Écran : chiffres du mois (utilisations par date de commande, remises par date de paiement, jours du Bénin), création et
  détail en panneau latéral (plein écran sur mobile).

### Installation du back-office (9 déc.)
- Seul le **back-office** s'installe : manifest `public/equipe.webmanifest` (portée `/admin`), déclaré par le layout
  `/admin` uniquement. Le site client reste purement web (§11). Nom sous l'icône : « MBZ équipe ».
- « Plus › Installer l'app et les notifications » : bouton « Installer » sur Android et ordinateur (Chrome, Edge) ; guide
  « Ajouter à l'écran d'accueil » sur iPhone (maquette « Accès »), proposé une fois après la première connexion.
- Pas de mode hors ligne ni de Serwist : l'app a besoin du réseau ; le service worker ne sert qu'aux notifications.
- Icônes tirées du logo vert (basse définition) : à régénérer avec `scripts/make-logos.py` quand la version HD arrive.
- Installer exige **HTTPS** : à tester sur l'adresse Netlify, pas sur l'adresse du réseau local.

## Points ouverts (ne pas trancher seul : demander)

- [x] ~~Zone de livraison dans le formulaire client~~ : **supprimée** (Wesley, 22 nov.), voir §1.
- [x] ~~**Précommande : statuts « Commandée chez le fournisseur » et « Arrivée en boutique »**~~ : **ajoutés** comme deux
      statuts de commande (Wesley, 2 déc.), voir « Précommandes : écran et statuts ».
- [x] ~~**Précommande : devenir du surplus à l'arrivage**~~ : **stock normal, au prix de vente classique du catalogue**
      (Wesley, 2 déc.). Le prix de précommande ne s'applique qu'aux paires réservées pendant la campagne.
- [x] ~~**Précommande : arrivage partiel**~~ : les commandes **payées depuis le plus longtemps** sont servies en premier,
      les autres restent « Commandée chez le fournisseur », client contacté sur WhatsApp (Wesley, 2 déc.).
- [x] ~~**Précommande : « Nouveau modèle »**~~ : la catégorie est **obligatoire** (Wesley, 2 déc.).
- [ ] **Maquette client `Installer.dc.html`** : inutilisée (le back-office a son propre guide). La retirer ?
- [ ] **Pointure maximale** : 50 retenu ; 51 a été mentionné en réunion.
- [ ] **Plage de pointures par défaut** dans Paramètres (ex. 38–46 pré-cochées à la création d'un
      produit) : proposée, pas décidée.
- [ ] **Déblocage d'un numéro bloqué** : qui peut le faire, et comment.
- [ ] Hébergement de production avant la semaine 6 : Netlify Free, Netlify Personal ou Vercel Pro.
- [ ] Date de prise en compte des remboursements (CdC §10) : appliquée comme décrit au §9, à confirmer
      formellement.
- [ ] **CGV : valider la proposition** de la page `/cgv` (annulation, échange, remboursement, données) et fournir les mentions légales.
- [ ] Identifiants et accès pour les tests en production (comptes, Cloudflare) : demandés par Andy.
