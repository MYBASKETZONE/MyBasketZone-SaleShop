# Maquette client — « Torn » V2 · Moderne déchiré

Site client : web mobile-first, rien à installer côté client. Design retenu : **V2 « Moderne déchiré »** (papier déchiré, palette V2.1 verte).
Source : projet Claude Design « Mybasketzone — PWA « Torn » », page « V2 · Moderne déchiré », état du 30 nov. 2026.
Ce dossier en est un export complet : il suffit pour coder, sans ouvrir le projet.

**Ce design a son propre système. Ne pas le mélanger avec ATELIER** (`../back-office/`), réservé au back-office.
La page « V1 · Première piste » du projet est **obsolète** : rien n'en vient ici, sauf le guide d'installation restylé (voir plus bas).

## Ordre de lecture

1. `captures/V2Systeme.png` puis `V2Systeme.dc.html` : palette, contrastes, anatomie du papier déchiré, étiquettes, contrôles, mouvement.
2. `styles/torn-tokens-composants.css` : tokens (variables CSS) et composants (boutons, puces, pointures, champs, scotch, animations). À reprendre tel quel.
3. `torn/torn.ts` : générateur des bords déchirés, photos arrachées et étiquettes papier (fonctions pures, sans dépendance).
4. L'écran à coder : sa capture, puis son `.dc.html`.

## Fichiers

| Fichier | Écran | Capture |
|---|---|---|
| `V2Systeme.dc.html` | Système : palette V2.1, contrastes, papier déchiré, composants, mouvement | `captures/V2Systeme.png` |
| `mobile/V2Menu.dc.html` | Menu du site (fond `--nav-mobile`) | `captures/mobile/V2Menu.png` |
| `mobile/V2Accueil.dc.html` | Accueil | `captures/mobile/V2Accueil.png` |
| `mobile/V2Catalogue.dc.html` | Catalogue (recherche, catégories, tri) | `captures/mobile/V2Catalogue.png` |
| `mobile/V2Produit.dc.html` | Fiche produit (autres coloris, demi-pointures, avis) | `captures/mobile/V2Produit.png` |
| `mobile/V2Panier.dc.html` | Panier et code promo (paire remisée au choix) | `captures/mobile/V2Panier.png` |
| `mobile/V2Commande.dc.html` | Formulaire de commande (prénom, nom, WhatsApp) | `captures/mobile/V2Commande.png` |
| `mobile/V2Confirmation.dc.html` | Commande réservée (12 h, ouverture WhatsApp, lien de suivi) | `captures/mobile/V2Confirmation.png` |
| `mobile/V2Suivi.dc.html` | Suivi · en attente de paiement | `captures/mobile/V2Suivi.png` |
| `mobile/V2Avis.dc.html` | Suivi · livrée + formulaire d'avis | `captures/mobile/V2Avis.png` |
| `mobile/V2Precommande.dc.html` | Précommande · campagne multi-modèles | `captures/mobile/V2Precommande.png` |
| `mobile/V2Etats.dc.html` | États et erreurs (panier vide, pointure prise, limites, code refusé, expirée, annulée, erreur réseau, lien invalide) | `captures/mobile/V2Etats.png` |
| `desktop/D2Accueil.dc.html` … `D2Precommande.dc.html` | Mêmes parcours en 1440 px : Accueil, Catalogue (filtres latéraux), Produit, Commande (panier + coordonnées sur une page), Confirmation (WhatsApp Web + QR), Suivi, Avis, Précommande | `captures/desktop/*.png` |
| `Installer.dc.html` | Guide « Ajouter à l'écran d'accueil » (iPhone), seul écran issu de la V1, **restylé en V2**. Voir point ouvert ci-dessous | `captures/Installer.png` |
| `assets/products/*.webp` | Photos des 5 paires de démonstration (fonds blanchis, recadrées) | |

Captures : rendu de l'état initial de chaque écran, mobile 390 px, desktop 1440 px, polices réelles.
**Pour chaque écran codé, comparer le rendu à sa capture** (structure, espacements, couleurs, typo) avant de le considérer terminé.

## Lire un `.dc.html`

Ce sont des **spécifications**, pas du code à importer (même format que le back-office) :
- haut du fichier : gabarit HTML avec styles en ligne (`{{valeur}}`, `<sc-if value>`), le CSS commun dans `<helmet>` ;
- bas du fichier : classe `Component` = données de démo, état initial et logique de l'écran (sélection de pointure, choix de la paire remisée, minuteur, quotas de précommande, formulaire d'avis…).
Les valeurs exactes (tailles, rayons, espacements) sont dans les styles en ligne : les reprendre, ne pas les arrondir.

## Règles de fidélité

- **Couleurs :** uniquement les variables de `styles/torn-tokens-composants.css`. Le noir `#000` sert au texte, jamais aux fonds.
  Accent `#D4FF3A` : compteur du panier, « Nouveau », chiffres de compte à rebours sur vert, jamais en aplat.
  Urgency `#E8572A` : stickers d'urgence et minuteurs, avec du texte noir.
  Bouton WhatsApp : fond `--primary`, pictogramme `#25D366`.
- **Typo :** Unbounded 500–900 (titres, prix), Montserrat 300–500 (labels en capitales, approche 0,2 à 0,3 em), Inter 400–800 (texte). Chargées avec `next/font`.
- **Papier déchiré** = accent, jamais sur un champ ou un texte long. Usages :
  - bas des bandeaux verts (héros, campagne), haut du pied de page ;
  - haut des feuilles blanches (fiche produit, « Comment ça marche ») ;
  - bas des cartes produit, coupon détaché ;
  - tickets du montant officiel ;
  - bandes déchirées (bandeaux) ;
  - photos arrachées et étiquettes papier.

  Les produire avec `torn/torn.ts`, en **SVG en ligne** ou en `clip-path`, avec une graine fixe par emplacement. Les formes exactes peuvent différer des captures ; l'épaisseur, l'âme blanche et l'ombre doivent correspondre.
- **Photos produit :** fond `--primary-tint`, image en `mix-blend-mode: multiply`. Les fonds blancs disparaissent ainsi dans le papier.
- **Pointures :** demi-pointures avec virgule (`42,5`), triées numériquement. Seules les pointures proposées pour la paire s'affichent, sans grille fixe.
- **Navigation identique partout :**
  - mobile : en-tête menu ☰ / logo / recherche / panier, fil d'Ariane sur les pages intérieures, pied de page vert ;
  - desktop : en-tête logo / Catalogue / Précommandes / Suivre ma commande / recherche / panier, pied de page vert à 4 colonnes ;
  - pas de barre d'onglets côté client.
- **Mouvement** (tableau dans `V2Systeme`) :
  - appui `scale(.97)` en 160 ms ;
  - cartes : entrée unique 280 ms, décalage de 40 ms par lot visible, pas de replay au filtrage ;
  - note « Ajoutée au panier » : 320 ms ;
  - compteur du panier : `scale(1.2)` une fois ;
  - minuteur : mis à jour une fois par minute, en `transform` ;
  - `prefers-reduced-motion` respecté partout.
- **Accessibilité :** vrais `<button>`, `<label>` sur les champs, `aria-pressed` sur les bascules, cibles de 44 px minimum. Contrastes AA vérifiés : voir le tableau dans `V2Systeme`.

## Décisions déjà reportées dans la maquette (voir `docs/decisions.md`)

- **Pas de zone de livraison** dans le formulaire (Wesley, 22 nov.). Une ligne indique que la livraison (lieu, délai, frais) se convient sur WhatsApp. Le ticket indique « Livraison non comprise ».
- **Pas de « Me prévenir »** sur les précommandes : la maquette n'en a pas, ne pas en ajouter.
- **Chaque coloris est une fiche distincte** : pas de sélecteur de couleur, mais un bloc « Autres coloris » qui renvoie vers les fiches sœurs.
- **Demi-pointures** de 36 à 50 sur la fiche, les quotas de précommande et le filtre desktop.
- **Pas de PWA ni de mode hors ligne côté client.** L'état « hors ligne » a été remplacé par « Erreur réseau à l'envoi ».

## À ne pas reprendre tel quel

- **Données de démonstration :**
  - prix, stocks et quotas ;
  - avis, noms et numéros ;
  - la commande MBZ-4821 ;
  - la campagne « Arrivage de décembre » ;
  - les coloris « Noir / Noir » et « Blanc / Vert pin » (sans photo).
- **Textes entre crochets** à remplacer : `[Description fournie par la boutique…]`, `[DATE D'ARRIVAGE]`.
- **QR code** de la confirmation desktop : image d'exemple, à générer à partir du vrai lien `wa.me`.
- **Pictogramme WhatsApp :** l'icône dessinée est une bulle générique. Utiliser le pictogramme officiel (ressources de marque Meta).
- **Photo `assets/products/docs.webp`** (Dr. Martens) : elle porte le filigrane d'un autre revendeur. À remplacer par une photo de la boutique avant la mise en ligne.

## Pas encore dessiné (ne pas inventer : demander)

Demandés le 21 nov., ces écrans n'existent pas encore dans la maquette :
- **Suivi, un écran par statut :** payée, remise au livreur, interrompue, annulée (motif + remboursement), échange (reste à payer / à rembourser).
- **Suivi d'une précommande :** frise En attente → Payée → Commandée chez le fournisseur → Arrivée en boutique → Remise au livreur → Livrée.
- **Avis :** « Avis publié », « en attente de vérification », mode modification (60 jours), lecture seule après 60 jours.
- **Précommandes :**
  - liste des campagnes (en cours / à venir / terminées) ;
  - campagne à venir, avec compte à rebours **sans « Me prévenir »** ;
  - campagne terminée ;
  - message « précommande et paires en stock dans des commandes séparées ».
- **Recherche :** panneau plein écran en mobile, surcouche en desktop, aucun résultat.
- **Pages simples :** Guide des tailles, CGV, Confidentialité, 404.
- **Desktop :** États & erreurs.

## Point ouvert propre à ce dossier

- **Guide d'installation (`Installer.dc.html`)** : le site client est « rien à installer », alors que le back-office est une PWA.
  À trancher : ce guide sert-il au personnel (installation du back-office, notifications push), ou faut-il le retirer ?
  Il est restylé en V2 mais pas relié aux autres écrans.
