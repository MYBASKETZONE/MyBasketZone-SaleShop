import { Suspense } from "react";
import type { ReactNode } from "react";

import { AdminShell, ShellSkeleton } from "../_components/admin-shell";

/**
 * Le back-office lit la session à CHAQUE requête (rôle, compte désactivé : pris en compte tout de suite). Next ne peut
 * donc pas préparer la coque à l'avance : l'avertissement « navigation instantanée » du mode dev est accepté ici
 * (`instant = false`). Mettre la session en cache dans le navigateur (`use cache: private`) retarderait la prise en
 * compte d'un retrait de droits. Le `loading.tsx` voisin garde un squelette pendant les changements de page.
 */
export const instant = false;

/**
 * Toutes les pages du back-office (hors connexion). La session est lue dans AdminShell, derrière
 * ce <Suspense> : jamais au niveau supérieur du layout (Cache Components).
 */
export default function ShellLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
