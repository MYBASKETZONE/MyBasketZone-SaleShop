"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { IconChevron, IconClose, IconMenu, IconSearch } from "./icons";
import { Wordmark } from "./logo";

type Props = {
  categories: string[];
  /** Pastille du panier (composant serveur sous Suspense) et son libellé. */
  cartBadge: ReactNode;
  cartLabel: ReactNode;
  whatsappHref: string | null;
};

const BIG = [
  { href: "/catalogue", label: "Catalogue" },
  { href: "/catalogue?tri=nouveautes", label: "Nouveautés" },
  { href: "/precommandes", label: "Précommandes" },
];
const SMALL = [{ href: "/suivi", label: "Suivre ma commande" }];

/** Menu mobile : panneau plein largeur sur fond `--nav-mobile`, fermé par Échap, par la croix ou par un lien. */
export function MobileMenu({ categories, cartBadge, cartLabel, whatsappHref }: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const openerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Une navigation referme le menu (ajustement d'état pendant le rendu, sans effet).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const opener = openerRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        aria-label="Ouvrir le menu"
        aria-expanded={open}
        aria-controls="menu-mobile"
        onClick={() => setOpen(true)}
        style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", marginLeft: -10, background: "none", border: 0, cursor: "pointer" }}
      >
        <IconMenu size={22} />
      </button>
      {open && (
        <>
          <div className="menu-veil" onClick={() => setOpen(false)} aria-hidden="true" />
          <div id="menu-mobile" className="menu-panel on-dark" role="dialog" aria-modal="true" aria-label="Menu">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 60, margin: "0 -10px 0 -6px" }}>
              <button
                ref={closeRef}
                type="button"
                aria-label="Fermer le menu"
                aria-expanded="true"
                aria-controls="menu-mobile"
                onClick={() => setOpen(false)}
                style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", color: "#FFFFFF", background: "none", border: 0, cursor: "pointer" }}
              >
                <IconClose size={22} />
              </button>
              <Link href="/" aria-label="Mybasketzone, accueil" style={{ display: "flex", minHeight: 44, alignItems: "center" }}>
                <Wordmark tone="blanc" height={46} />
              </Link>
              <Link href="/panier" aria-label="Panier" style={{ position: "relative", width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <IconCartInline />
                <span className="menu-open-badge-wrap">{cartBadge}</span>
                <span className="sr">{cartLabel}</span>
              </Link>
            </div>
            <form action="/catalogue" role="search" style={{ position: "relative" }}>
              <label htmlFor="menu-q" className="sr">Rechercher</label>
              <span style={{ position: "absolute", left: 16, top: 16, color: "var(--text-2)" }}><IconSearch size={20} /></span>
              <input id="menu-q" name="q" className="input2" type="search" placeholder="Air Force, Samba, 550…" style={{ paddingLeft: 46 }} />
            </form>
            <nav aria-label="Menu principal">
              <ul>
                {BIG.map((l) => (
                  <li key={l.href} style={{ borderBottom: "1px solid var(--text-on-primary-2)" }}>
                    <Link href={l.href} className="menu-link" style={{ font: "800 22px var(--font-unbounded), Unbounded, sans-serif", letterSpacing: "-.02em" }}>
                      {l.label}
                      <IconChevron size={18} stroke="rgba(255,255,255,.72)" />
                    </Link>
                  </li>
                ))}
                {SMALL.map((l) => (
                  <li key={l.href} style={{ borderBottom: "1px solid var(--text-on-primary-2)" }}>
                    <Link href={l.href} className="menu-link" style={{ font: "600 16px var(--font-inter), Inter, sans-serif" }}>
                      {l.label}
                      <IconChevron size={18} stroke="rgba(255,255,255,.72)" />
                    </Link>
                  </li>
                ))}
                {whatsappHref && (
                  <li style={{ borderBottom: "1px solid var(--text-on-primary-2)" }}>
                    <a href={whatsappHref} className="menu-link" style={{ font: "600 16px var(--font-inter), Inter, sans-serif" }}>
                      Nous écrire sur WhatsApp
                      <IconChevron size={18} stroke="rgba(255,255,255,.72)" />
                    </a>
                  </li>
                )}
              </ul>
            </nav>
            {categories.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {categories.map((c) => (
                  <Link key={c} href={`/catalogue?categorie=${encodeURIComponent(c)}`} className="chip ft-chip">
                    {c}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

function IconCartInline() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}>
      <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3Z" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </svg>
  );
}

/** Bouton ☰ affiché avant l'hydratation du menu. */
export function MenuButtonFallback() {
  return (
    <button
      type="button"
      aria-label="Ouvrir le menu"
      disabled
      style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", marginLeft: -10, background: "none", border: 0 }}
    >
      <IconMenu size={22} />
    </button>
  );
}
