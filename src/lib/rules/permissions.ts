import type { StaffRole } from "@/db/schema/enums";

/**
 * Droits par rôle (CdC §3 + decisions.md §10). Vérifiés CÔTÉ SERVEUR à chaque action ;
 * l'interface masque (jamais ne grise) ce qui est interdit.
 *
 * Hypothèses à confirmer : « Chargé du flow » peut annuler/échanger (CdC §3 : « changer
 * les statuts »), et seul l'Administrateur modifie produits et stock (le flow le consulte).
 */
export const capabilities = [
  "products.manage",
  "stock.view",
  "stock.adjust",
  "orders.process",
  "orders.cancel",
  "orders.exchange",
  "preorders.manage",
  "preorders.receive",
  "promo.manage",
  "reviews.moderate",
  "sales.offplatform.create",
  "sales.offplatform.void",
  "ledger.correction.create",
  "reports.view",
  "staff.manage",
  "settings.manage",
] as const;

export type Capability = (typeof capabilities)[number];

const matrix: Record<StaffRole, ReadonlySet<Capability>> = {
  admin: new Set(capabilities),
  flow: new Set<Capability>([
    "stock.view",
    "orders.process",
    "orders.cancel",
    "orders.exchange",
    "preorders.receive",
    "sales.offplatform.create",
  ]),
  accounting: new Set<Capability>([
    "reports.view",
    "sales.offplatform.create",
    "sales.offplatform.void",
    "ledger.correction.create",
  ]),
};

export function isStaffRole(value: unknown): value is StaffRole {
  return value === "admin" || value === "flow" || value === "accounting";
}

export function can(role: unknown, capability: Capability): boolean {
  return isStaffRole(role) && matrix[role].has(capability);
}

/** Libellés affichés (la valeur stockée reste admin / flow / accounting). */
export const roleLabels: Record<StaffRole, string> = {
  admin: "Administrateur",
  flow: "Chargé du flow",
  accounting: "Comptabilité",
};

/** Vrai si le rôle a AU MOINS UNE des capacités listées. */
export function canAny(role: unknown, list: readonly Capability[]): boolean {
  return list.some((capability) => can(role, capability));
}
