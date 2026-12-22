"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/catalogue", label: "Catalogue" },
  { href: "/precommandes", label: "Précommandes" },
  { href: "/suivi", label: "Suivre ma commande" },
];

/** Navigation principale desktop : le lien de la page courante est souligné. */
export function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principale" style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
      {LINKS.map((l) => {
        // La page d'une campagne (/precommande/…) fait partie de la rubrique « Précommandes ».
        const current = pathname === l.href || pathname.startsWith(`${l.href}/`) || (l.href === "/precommandes" && pathname.startsWith("/precommande/"));
        return (
          <Link
            key={l.href}
            href={l.href}
            className="dlink"
            aria-current={current ? "page" : undefined}
            style={current ? { textDecoration: "underline", textDecorationThickness: 2, textUnderlineOffset: 6 } : undefined}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Rendu avant que l'adresse courante soit connue (aucun lien souligné). */
export function DesktopNavFallback() {
  return (
    <nav aria-label="Principale" style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="dlink">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
