# Décisions — Mybasketzone

Ce fichier complète `cahier-des-charges.md` (CdC v2 du 17 nov. 2026).
**En cas de conflit, ce fichier prévaut.** Sources : réunion du 22 nov. 2026 (Wesley, Andy ATOHOUN)
et revue de la maquette ATELIER (20 → 22 nov. 2026).

Chaque décision indique l'écran de maquette qui la montre (`docs/design/…`).

---

## 1. Livraison

- **Plus de zones de livraison dans l'application.** La livraison (zone, adresse, frais, agence) se
  règle à la main, en conversation WhatsApp avec le client. Le back-office n'a ni section ni paramètre
  « zones ».
- Les frais de livraison restent hors du chiffre d'affaires et du bénéfice (CdC §2).
- ⚠️ Le formulaire de commande client du CdC (§4.2) demandait une « zone de livraison » : voir les
  points ouverts.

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

---

## Points ouverts (ne pas trancher seul : demander)

- [ ] **Zone de livraison dans le formulaire client** : le CdC §4.2 la demande, mais les zones ont été
      retirées du back-office. Champ libre, champ supprimé, ou gardé pour information seulement ?
- [ ] **Pointure maximale** : 50 retenu ; 51 a été mentionné en réunion.
- [ ] **Plage de pointures par défaut** dans Paramètres (ex. 38–46 pré-cochées à la création d'un
      produit) : proposée, pas décidée.
- [ ] **Déblocage d'un numéro bloqué** : qui peut le faire, et comment.
- [ ] Hébergement de production avant la semaine 6 : Netlify Free, Netlify Personal ou Vercel Pro.
- [ ] Date de prise en compte des remboursements (CdC §10) : appliquée comme décrit au §9, à confirmer
      formellement.
- [ ] Rédaction des CGV : annulation, remboursement, conditions de précommande.
- [ ] Identifiants et accès pour les tests en production (comptes, Cloudflare) : demandés par Andy.
