import { describe, expect, it } from "vitest";

import {
  canAccess,
  desktopNav,
  mobileTabs,
  moreGroups,
  NAV_ITEMS,
  resolveRoute,
  visibleItems,
} from "./admin-nav";
import { capabilities } from "./permissions";

const keys = (items: { key: string }[]) => items.map((i) => i.key);
const desktopKeys = (role: string) => {
  const nav = desktopNav(role);
  return [...nav.sections.flatMap((s) => keys(s.items)), ...keys(nav.footer)];
};

describe("barre latérale desktop, par rôle (maquette desktop/Dashboard)", () => {
  it("Administrateur : tout", () => {
    expect(desktopKeys("admin")).toEqual([
      "dashboard", "orders", "preorders", "products", "stock", "promoCodes", "reviews", "sales", "reports", "settings",
    ]);
  });

  it("Chargé du flow : ni produits, ni codes promo, ni avis, ni rapports, ni paramètres", () => {
    expect(desktopKeys("flow")).toEqual(["dashboard", "orders", "preorders", "stock", "sales"]);
  });

  it("Comptabilité : tableau de bord, saisies et rapports seulement", () => {
    expect(desktopKeys("accounting")).toEqual(["dashboard", "sales", "reports"]);
  });

  it("un groupe sans entrée disparaît (le Catalogue du flow ne garde que Stock)", () => {
    expect(desktopNav("accounting").sections.map((s) => s.label)).toEqual(["Activité", "Finance"]);
    expect(desktopNav("flow").sections.map((s) => s.label)).toEqual(["Activité", "Catalogue", "Finance"]);
  });

  it("Paramètres est épinglé en bas, pour l'Administrateur seulement", () => {
    expect(keys(desktopNav("admin").footer)).toEqual(["settings"]);
    expect(desktopNav("flow").footer).toEqual([]);
  });

  it("rôle inconnu, absent ou « client » : aucun menu", () => {
    for (const role of [null, undefined, "client", ""]) {
      expect(visibleItems(role).filter((i) => i.requires !== null)).toEqual([]);
    }
  });
});

describe("tab bar mobile (Accueil / Commandes / Stock / Plus)", () => {
  it("Administrateur et Chargé du flow : Accueil, Commandes, Stock", () => {
    expect(keys(mobileTabs("admin"))).toEqual(["dashboard", "orders", "stock"]);
    expect(keys(mobileTabs("flow"))).toEqual(["dashboard", "orders", "stock"]);
  });
  it("Comptabilité : Accueil, Rapports, Saisies", () => {
    expect(keys(mobileTabs("accounting"))).toEqual(["dashboard", "reports", "sales"]);
  });
  it("libellés courts de la maquette", () => {
    expect(mobileTabs("admin").map((i) => i.tabLabel ?? i.label)).toEqual(["Accueil", "Commandes", "Stock"]);
    expect(mobileTabs("accounting").map((i) => i.tabLabel ?? i.label)).toEqual(["Accueil", "Rapports", "Saisies"]);
  });
});

describe("écran mobile « Plus »", () => {
  const flat = (role: string) => moreGroups(role).flatMap((g) => keys(g.items));

  it("Administrateur : ce qui n'est pas dans la tab bar", () => {
    expect(flat("admin")).toEqual(["preorders", "products", "promoCodes", "reviews", "sales", "reports", "settings", "install"]);
  });
  it("Chargé du flow : précommandes, saisies et installation", () => {
    expect(flat("flow")).toEqual(["preorders", "sales", "install"]);
  });
  it("Comptabilité : corrections financières et installation, jamais les commandes", () => {
    expect(flat("accounting")).toEqual(["corrections", "install"]);
    expect(flat("accounting")).not.toContain("orders");
  });
  it("les « corrections financières » ne sont proposées qu'à la Comptabilité", () => {
    expect(flat("admin")).not.toContain("corrections");
    expect(flat("flow")).not.toContain("corrections");
  });
  it("sous-titre propre au Chargé du flow sur les précommandes", () => {
    const pre = moreGroups("flow").flatMap((g) => g.items).find((i) => i.key === "preorders");
    expect(pre?.subtitle).toBe("Arrivages à pointer");
    const adminPre = moreGroups("admin").flatMap((g) => g.items).find((i) => i.key === "preorders");
    expect(adminPre?.subtitle).toBe("Campagnes, arrivages, annonces");
  });
});

describe("gardes de pages", () => {
  it("chaque page protégée refuse les rôles sans la capacité", () => {
    expect(canAccess("flow", "products")).toBe(false);
    expect(canAccess("accounting", "orders")).toBe(false);
    expect(canAccess("accounting", "stock")).toBe(false);
    expect(canAccess("flow", "reports")).toBe(false);
    expect(canAccess("flow", "settings")).toBe(false);
    expect(canAccess("admin", "settings")).toBe(true);
    expect(canAccess("flow", "preorders")).toBe(true);
    expect(canAccess("accounting", "dashboard")).toBe(true);
  });

  it("toute capacité citée par la navigation existe", () => {
    for (const item of NAV_ITEMS) for (const c of item.requires ?? []) expect(capabilities).toContain(c);
  });
});

describe("resolveRoute", () => {
  it("/admin = tableau de bord, jamais actif sur les autres pages", () => {
    expect(resolveRoute("/admin", "admin")).toMatchObject({ activeKey: "dashboard", title: "Tableau de bord", backToMore: false, activeTab: "dashboard" });
    expect(resolveRoute("/admin/orders", "admin").activeKey).toBe("orders");
  });
  it("tolère le « / » final et les sous-chemins", () => {
    expect(resolveRoute("/admin/orders/", "admin").activeKey).toBe("orders");
    expect(resolveRoute("/admin/orders/MBZ-K7Q2XM", "admin")).toMatchObject({ activeKey: "orders", crumbs: [{ label: "Accueil", href: "/admin" }, { label: "Commandes", href: "/admin/orders" }] });
  });
  it("un écran ouvert depuis Plus : bouton retour et onglet Plus mis en avant", () => {
    expect(resolveRoute("/admin/products", "admin")).toMatchObject({ backToMore: true, activeTab: "more" });
    expect(resolveRoute("/admin/orders", "admin")).toMatchObject({ backToMore: false, activeTab: "orders" });
  });
  it("Plus lui-même met l'onglet Plus en avant", () => {
    expect(resolveRoute("/admin/more", "admin")).toMatchObject({ title: "Plus", activeTab: "more", backToMore: false });
  });
  it("Saisies : onglet pour la Comptabilité, écran « Plus » pour le flow", () => {
    expect(resolveRoute("/admin/sales", "accounting")).toMatchObject({ activeTab: "sales", backToMore: false });
    expect(resolveRoute("/admin/sales", "flow")).toMatchObject({ activeTab: "more", backToMore: true });
  });
  it("Nouvelle vente", () => {
    expect(resolveRoute("/admin/sales/new", "flow")).toMatchObject({
      title: "Nouvelle vente",
      crumbs: [{ label: "Accueil", href: "/admin" }, { label: "Saisies hors plateforme", href: "/admin/sales" }, { label: "Nouvelle vente" }],
    });
  });
});

describe("sous-page Import initial", () => {
  it("garde Produits actif, avec titre et fil d'Ariane propres", () => {
    expect(resolveRoute("/admin/products/import", "admin")).toMatchObject({
      activeKey: "products",
      title: "Import initial",
      crumbs: [
        { label: "Accueil", href: "/admin" },
        { label: "Produits", href: "/admin/products" },
        { label: "Import initial" },
      ],
    });
  });
});
