# Maquette ATELIER — back-office Mybasketzone

Référence visuelle et fonctionnelle pour le développement (pas du code de production).

- `styles/atelier-tokens-composants.css` : tokens (couleurs, typos, rayons, thèmes `.t-paper` / `.t-ink`) et composants (boutons, badges, statuts, tableaux, inputs, toasts…). Réutilisable presque tel quel.
- `styles/atelier-mobile.css` : structure mobile (barre du haut, tab bar, FAB, bottom sheets).
- `desktop/*.dc.html`, `mobile/*.dc.html` : un fichier par écran. Format interne de Claude Design :
  le HTML est le gabarit (`{{valeur}}`, `<sc-if>`, `<sc-for>`), la logique d'écran (données de démo,
  règles, validations, transitions de statut) est dans la classe `Component` en bas de chaque fichier.
  Ces fichiers ne s'ouvrent pas seuls dans un navigateur : à lire comme spécification.
- `Main.dc.html` : planche du design system (couleurs, typo, composants, états, navigation).

Pour la conversion : un écran à la fois, en composants React, en gardant les classes et variables CSS ci-dessus.

- `captures/` : une capture PNG par écran (desktop 1440 px, mobile 390 px), à utiliser comme référence visuelle.
