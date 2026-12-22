import type { StaffRole } from "@/db/schema/enums";

import { canAny, type Capability } from "./permissions";

/**
 * Navigation du back-office (maquette desktop/Dashboard + mobile/Dashboard et Plus).
 * Une seule source pour la barre latérale, la tab bar, l'écran « Plus » et les gardes de pages :
 * la visibilité d'un menu DÉRIVE des capacités (permissions.ts), il n'y a pas de seconde matrice.
 * Un menu interdit est absent de la liste (masqué), jamais grisé.
 */
export type NavKey =
  | "dashboard"
  | "orders"
  | "preorders"
  | "products"
  | "stock"
  | "promoCodes"
  | "reviews"
  | "sales"
  | "reports"
  | "settings"
  | "corrections"
  | "install";

export type IconName =
  | "dashboard"
  | "orders"
  | "preorders"
  | "products"
  | "stock"
  | "promo"
  | "reviews"
  | "sales"
  | "reports"
  | "settings"
  | "bell";

export type NavSection = "activity" | "catalog" | "finance" | "account";

export const sectionLabels: Record<NavSection, string> = {
  activity: "Activité",
  catalog: "Catalogue",
  finance: "Finance",
  account: "Compte",
};

export type NavItem = {
  key: NavKey;
  label: string;
  href: string;
  icon: IconName;
  section: NavSection;
  /** Au moins une de ces capacités ; `null` = tout le personnel connecté. */
  requires: readonly Capability[] | null;
  /** Présent dans la barre latérale desktop. */
  desktop: boolean;
  /** Réservé à ces rôles (en plus des capacités). */
  onlyRoles?: readonly StaffRole[];
  /** Libellé court de la tab bar mobile (par défaut : `label`). */
  tabLabel?: string;
  /** Sous-titre affiché dans l'écran mobile « Plus ». */
  sub?: string;
  /** Sous-titre spécifique au Chargé du flow. */
  subFlow?: string;
};

export const HOME_HREF = "/admin";
export const MORE_HREF = "/admin/more";
export const LOGIN_HREF = "/admin/login";
export const FORGOT_PASSWORD_HREF = "/admin/forgot-password";
export const RESET_PASSWORD_HREF = "/admin/reset-password";
/** Pages du back-office accessibles sans session. */
export const PUBLIC_ADMIN_PATHS: readonly string[] = [LOGIN_HREF, FORGOT_PASSWORD_HREF, RESET_PASSWORD_HREF];
export const NEW_SALE_HREF = "/admin/sales/new";
export const PRODUCT_IMPORT_HREF = "/admin/products/import";

/** Sous-pages : titre et dernier élément du fil d'Ariane (la page parente reste le menu actif). */
const SUB_PAGES: Record<string, string> = {
  [NEW_SALE_HREF]: "Nouvelle vente",
  [PRODUCT_IMPORT_HREF]: "Import initial",
};

export const NAV_ITEMS: readonly NavItem[] = [
  { key: "dashboard", label: "Tableau de bord", tabLabel: "Accueil", href: "/admin", icon: "dashboard", section: "activity", requires: null, desktop: true },
  { key: "orders", label: "Commandes", href: "/admin/orders", icon: "orders", section: "activity", requires: ["orders.process"], desktop: true },
  {
    key: "preorders",
    label: "Précommandes",
    href: "/admin/preorders",
    icon: "preorders",
    section: "activity",
    requires: ["preorders.manage", "preorders.receive"],
    desktop: true,
    sub: "Campagnes, arrivages, annonces",
    subFlow: "Arrivages à pointer",
  },
  { key: "products", label: "Produits", href: "/admin/products", icon: "products", section: "catalog", requires: ["products.manage"], desktop: true, sub: "Fiches, photos, visibilité" },
  { key: "stock", label: "Stock", href: "/admin/stock", icon: "stock", section: "catalog", requires: ["stock.view"], desktop: true },
  { key: "promoCodes", label: "Codes promo", href: "/admin/promo-codes", icon: "promo", section: "catalog", requires: ["promo.manage"], desktop: true },
  { key: "reviews", label: "Avis", href: "/admin/reviews", icon: "reviews", section: "catalog", requires: ["reviews.moderate"], desktop: true, sub: "À modérer" },
  {
    key: "sales",
    label: "Saisies hors plateforme",
    tabLabel: "Saisies",
    href: "/admin/sales",
    icon: "sales",
    section: "finance",
    requires: ["sales.offplatform.create"],
    desktop: true,
    sub: "Ventes WhatsApp, Instagram, boutique",
  },
  {
    key: "reports",
    label: "Rapports",
    href: "/admin/reports",
    icon: "reports",
    section: "finance",
    requires: ["reports.view"],
    desktop: true,
    sub: "CA et bénéfice par jour, rapport du dimanche",
  },
  // Raccourci de l'écran « Plus » de la Comptabilité (même écran que les saisies).
  {
    key: "corrections",
    label: "Corrections financières",
    href: "/admin/sales",
    icon: "sales",
    section: "finance",
    requires: ["ledger.correction.create"],
    desktop: false,
    onlyRoles: ["accounting"],
  },
  {
    key: "settings",
    label: "Paramètres",
    href: "/admin/settings",
    icon: "settings",
    section: "account",
    requires: ["settings.manage"],
    desktop: true,
    sub: "Équipe, boutique, règles, numéros bloqués",
  },
  { key: "install", label: "Installer l’app et les notifications", href: "/admin/install", icon: "bell", section: "account", requires: null, desktop: false },
];

const byKey = new Map(NAV_ITEMS.map((item) => [item.key, item]));

export function navItem(key: NavKey): NavItem {
  return byKey.get(key)!;
}

export function canSee(role: unknown, item: NavItem): boolean {
  if (item.onlyRoles && !item.onlyRoles.includes(role as StaffRole)) return false;
  return item.requires === null || canAny(role, item.requires);
}

/** Le rôle peut-il ouvrir cette page ? (utilisé par les gardes côté serveur) */
export function canAccess(role: unknown, key: NavKey): boolean {
  return canSee(role, navItem(key));
}

export function visibleItems(role: unknown): NavItem[] {
  return NAV_ITEMS.filter((item) => canSee(role, item));
}

export type DesktopNav = {
  sections: { section: NavSection; label: string; items: NavItem[] }[];
  /** Épinglé en bas de la barre latérale (Paramètres). */
  footer: NavItem[];
};

/** Barre latérale : groupes Activité / Catalogue / Finance, Paramètres en bas. Un groupe vide disparaît. */
export function desktopNav(role: unknown): DesktopNav {
  const items = visibleItems(role).filter((item) => item.desktop);
  const sections = (["activity", "catalog", "finance"] as const)
    .map((section) => ({
      section,
      label: sectionLabels[section],
      items: items.filter((item) => item.section === section),
    }))
    .filter((group) => group.items.length > 0);
  return { sections, footer: items.filter((item) => item.section === "account") };
}

/**
 * Tab bar mobile : Accueil / Commandes / Stock / Plus.
 * La Comptabilité n'a pas accès aux commandes : Accueil / Rapports / Saisies / Plus.
 */
export function mobileTabs(role: unknown): NavItem[] {
  const keys: NavKey[] = canAccess(role, "orders") ? ["dashboard", "orders", "stock"] : ["dashboard", "reports", "sales"];
  return keys.map(navItem).filter((item) => canSee(role, item));
}

export type MoreGroup = { section: NavSection; label: string; items: (NavItem & { subtitle?: string })[] };

/** Écran mobile « Plus » : tout ce qui est permis et ne figure pas déjà dans la tab bar. */
export function moreGroups(role: unknown): MoreGroup[] {
  const tabKeys = new Set(mobileTabs(role).map((item) => item.key));
  const items = visibleItems(role).filter((item) => !tabKeys.has(item.key));
  return (["activity", "catalog", "finance", "account"] as const)
    .map((section) => ({
      section,
      label: sectionLabels[section],
      items: items
        .filter((item) => item.section === section)
        .map((item) => ({ ...item, subtitle: role === "flow" && item.subFlow ? item.subFlow : item.sub })),
    }))
    .filter((group) => group.items.length > 0);
}

export type RouteInfo = {
  /** Entrée de menu active (`null` pour « Plus »). */
  activeKey: NavKey | null;
  title: string;
  crumbs: { label: string; href?: string }[];
  /** Écran qui n'est pas dans la tab bar : bouton retour vers « Plus » sur mobile. */
  backToMore: boolean;
  /** Onglet à mettre en avant dans la tab bar (« more » pour les écrans ouverts depuis Plus). */
  activeTab: NavKey | "more";
};

/** Entrée dont l'adresse est la plus longue à préfixer le chemin ; `/admin` n'est que le tableau de bord. */
export function resolveRoute(pathname: string, role: unknown): RouteInfo {
  const path = pathname.replace(/\/+$/, "") || "/";
  const tabKeys = new Set(mobileTabs(role).map((item) => item.key));

  if (path === MORE_HREF) {
    return { activeKey: null, title: "Plus", crumbs: [{ label: "Accueil", href: HOME_HREF }, { label: "Plus" }], backToMore: false, activeTab: "more" };
  }

  const match = visibleItems(role)
    .filter((item) => path === item.href || (item.href !== HOME_HREF && path.startsWith(item.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0];

  if (!match) {
    return { activeKey: null, title: "Accès", crumbs: [{ label: "Accueil", href: HOME_HREF }], backToMore: false, activeTab: "dashboard" };
  }

  const crumbs: RouteInfo["crumbs"] = [{ label: "Accueil", href: HOME_HREF }];
  if (match.key === "dashboard") {
    crumbs.push({ label: match.label });
  } else if (path === match.href) {
    crumbs.push({ label: match.label });
  } else {
    crumbs.push({ label: match.label, href: match.href });
    const sub = SUB_PAGES[path];
    if (sub) crumbs.push({ label: sub });
  }

  const inTabs = tabKeys.has(match.key);
  return {
    activeKey: match.key,
    title: SUB_PAGES[path] ?? match.label,
    crumbs,
    backToMore: !inTabs,
    activeTab: inTabs ? match.key : "more",
  };
}
