"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import {
  desktopNav,
  HOME_HREF,
  mobileTabs,
  MORE_HREF,
  NEW_SALE_HREF,
  type NavItem,
  resolveRoute,
} from "@/lib/rules/admin-nav";
import { authClient } from "@/lib/auth-client";
import { canAny, roleLabels } from "@/lib/rules/permissions";
import type { StaffRole } from "@/db/schema/enums";

import { Icon, LogoMark } from "./icons";
import { ShellContext } from "./shell-context";

export type Theme = "paper" | "ink";

type Props = {
  role: StaffRole;
  userName: string;
  initials: string;
  initialTheme: Theme;
  initialCollapsed: boolean;
  children: ReactNode;
};

const ONE_YEAR = 60 * 60 * 24 * 365;
const writeCookie = (name: string, value: string) => {
  document.cookie = `${name}=${value}; path=/admin; max-age=${ONE_YEAR}; samesite=lax`;
};

/**
 * Coque du back-office : barre latérale fixe (desktop) ou barre du haut + tab bar + bouton « + »
 * (mobile). Un seul <main>, la bascule se fait en CSS à 900 px. Les menus affichés dérivent du rôle ;
 * les droits sont de toute façon revérifiés côté serveur par chaque page.
 */
export function ShellFrame({ role, userName, initials, initialTheme, initialCollapsed, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  const nav = desktopNav(role);
  const tabs = mobileTabs(role);
  const route = resolveRoute(pathname, role);
  const roleLabel = roleLabels[role];
  const expanded = !collapsed;
  const canSell = canAny(role, ["sales.offplatform.create"]);

  const toggleTheme = () => {
    const next: Theme = theme === "ink" ? "paper" : "ink";
    setTheme(next);
    writeCookie("mbz-theme", next);
  };
  const toggleSide = () => {
    setCollapsed(!collapsed);
    writeCookie("mbz-side", collapsed ? "open" : "collapsed");
  };
  const logout = async () => {
    await authClient.signOut();
    router.replace("/admin/login");
    router.refresh();
  };

  const navLink = (item: NavItem) => {
    const on = route.activeKey === item.key;
    return (
      <Link
        key={item.key}
        className={`nav-item${on ? " on" : ""}${expanded ? "" : " mini"}`}
        href={item.href}
        aria-current={on ? "page" : undefined}
        aria-label={item.label}
        title={item.label}
      >
        <Icon name={item.icon} />
        {expanded && <span>{item.label}</span>}
      </Link>
    );
  };

  return (
    <ShellContext value={{ theme, toggleTheme, logout }}>
    <div className={`root t-${theme} shell`}>
      {/* ============ BARRE LATÉRALE (desktop) ============ */}
      <aside className="side only-d" style={{ width: expanded ? 256 : 76 }} aria-label="Navigation">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, height: 48, padding: "0 4px 0 6px", marginBottom: 8 }}>
          <Link href={HOME_HREF} style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "var(--ink)" }} aria-label="Mybasketzone — accueil">
            <span className="m-logo"><LogoMark /></span>
            {expanded && (
              <span style={{ display: "flex", flexDirection: "column", lineHeight: 1, gap: 3 }}>
                <span className="ov" style={{ fontSize: 9, lineHeight: "9px", letterSpacing: ".34em" }}>My</span>
                <span style={{ fontFamily: "var(--font-unbounded), Unbounded, sans-serif", fontWeight: 600, fontSize: 14, lineHeight: "14px" }}>BASKET</span>
                <span className="ov" style={{ fontSize: 9, lineHeight: "9px", letterSpacing: ".34em" }}>Zone</span>
              </span>
            )}
          </Link>
          {expanded && (
            <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={toggleSide} aria-label="Replier la barre latérale" aria-expanded="true">
              <Icon name="sidebar" />
            </button>
          )}
        </div>
        {!expanded && (
          <button type="button" className="nav-item mini btn-like" onClick={toggleSide} aria-label="Déplier la barre latérale" aria-expanded="false">
            <Icon name="sidebar" />
          </button>
        )}

        {nav.sections.map((group) => (
          <div key={group.section} style={{ display: "contents" }}>
            {expanded && <span className="ov grp">{group.label}</span>}
            {group.items.map(navLink)}
          </div>
        ))}

        <div style={{ flex: 1, minHeight: 24 }} />
        {nav.footer.map(navLink)}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 6px 2px", marginTop: 8, borderTop: "1px solid var(--line)" }}>
          <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--sunken)", border: "1px solid var(--line-2)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 13, flex: "none" }}>
            {initials}
          </span>
          {expanded && (
            <>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <strong style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{userName}</strong>
                <span className="faint" style={{ fontSize: 12 }}>{roleLabel}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={logout} aria-label="Se déconnecter">
                <Icon name="logout" small />
              </button>
            </>
          )}
        </div>
      </aside>

      {/* ============ CONTENU ============ */}
      <div className="content">
        <div className="top-bar only-d">
          <nav className="crumb" aria-label="Fil d’Ariane">
            {route.crumbs.map((crumb, index) => {
              const last = index === route.crumbs.length - 1;
              return (
                <span key={`${crumb.label}-${index}`} style={{ display: "contents" }}>
                  {index > 0 && <Icon name="chevron" small />}
                  {last || !crumb.href ? (
                    <span style={{ color: "var(--ink)" }} aria-current={last ? "page" : undefined}>{crumb.label}</span>
                  ) : (
                    <Link href={crumb.href}>{crumb.label}</Link>
                  )}
                </span>
              );
            })}
          </nav>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={toggleTheme} aria-label={theme === "ink" ? "Passer en thème Papier" : "Passer en thème Encre"} aria-pressed={theme === "ink"}>
            <Icon name="moon" />
          </button>
        </div>

        <header className="m-top only-m">
          <div className="mhead">
            {route.backToMore ? (
              <Link className="mback" href={MORE_HREF} aria-label="Retour au menu Plus"><Icon name="back" /></Link>
            ) : (
              <span className="m-logo" aria-hidden="true"><LogoMark /></span>
            )}
            <h1 className="disp" style={{ margin: 0, fontSize: 22, lineHeight: "28px" }}>
              {route.activeKey === "dashboard" ? "Accueil" : route.title}
            </h1>
          </div>
        </header>

        <h1 className="disp page-title only-d">{route.title}</h1>

        <main className="main">{children}</main>
      </div>

      {/* ============ TAB BAR + BOUTON « + » (mobile) ============ */}
      <nav className="tabbar only-m" aria-label="Navigation principale">
        {tabs.map((item) => (
          <Link key={item.key} className={`tab${route.activeTab === item.key ? " on" : ""}`} href={item.href} aria-current={route.activeTab === item.key ? "page" : undefined}>
            <span className="ic"><Icon name={item.key === "dashboard" ? "home" : item.icon} /></span>
            {item.tabLabel ?? item.label}
          </Link>
        ))}
        <Link className={`tab${route.activeTab === "more" ? " on" : ""}`} href={MORE_HREF} aria-current={route.activeTab === "more" ? "page" : undefined}>
          <span className="ic"><Icon name="more" /></span>
          Plus
        </Link>
      </nav>

      {canSell && route.activeKey === "dashboard" && (
        <Link className="fab only-m" href={NEW_SALE_HREF} aria-label="Nouvelle vente">
          <Icon name="plus" size={24} />
        </Link>
      )}
    </div>
    </ShellContext>
  );
}
