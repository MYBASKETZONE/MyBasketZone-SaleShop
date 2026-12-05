import Link from "next/link";
import { Suspense } from "react";

import { getCatalog } from "@/db/queries/catalog";
import { getShopInfo } from "@/db/queries/shop";
import { facet } from "@/lib/rules/catalog";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { CartBadge, cartLabel } from "./cart-badge";
import { IconBag, IconSearch } from "./icons";
import { Wordmark } from "./logo";
import { MenuButtonFallback, MobileMenu } from "./mobile-menu";
import { DesktopNav, DesktopNavFallback } from "./nav-links";

async function CartLabel() {
  return <>{await cartLabel()}</>;
}

export async function Header() {
  const [catalog, shop] = await Promise.all([getCatalog(), getShopInfo()]);
  const categories = facet(catalog.products, (p) => p.category).map((f) => f.value);
  const badge = (desktop: boolean) => (
    <Suspense fallback={null}>
      <CartBadge desktop={desktop} />
    </Suspense>
  );
  const label = (
    <Suspense fallback="Panier">
      <CartLabel />
    </Suspense>
  );

  return (
    <header className="hd">
      {/* Mobile : menu ☰ / logo / recherche / panier */}
      <div className="hd-m hide-d">
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Suspense fallback={<MenuButtonFallback />}>
            <MobileMenu
              categories={categories}
              cartBadge={badge(false)}
              cartLabel={label}
              whatsappHref={whatsappLink(shop.whatsappE164)}
            />
          </Suspense>
          <Link href="/" aria-label="Mybasketzone, accueil" style={{ display: "flex", minHeight: 44, alignItems: "center" }}>
            <Wordmark height={46} />
          </Link>
        </div>
        <div style={{ display: "flex" }}>
          <Link href="/catalogue" aria-label="Rechercher" style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <IconSearch size={21} />
          </Link>
          <Link href="/panier" style={{ position: "relative", width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <IconBag size={22} />
            {badge(false)}
            <span className="sr">{label}</span>
          </Link>
        </div>
      </div>

      {/* Desktop : logo / navigation / recherche / panier */}
      <div className="wrap hd-d hide-m">
        <Link href="/" aria-label="Mybasketzone, accueil" style={{ display: "flex", minHeight: 44, alignItems: "center" }}>
          <Wordmark height={56} />
        </Link>
        <Suspense fallback={<DesktopNavFallback />}>
          <DesktopNav />
        </Suspense>
        <div style={{ flex: "1 1 220px", display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center" }}>
          <form action="/catalogue" role="search" style={{ position: "relative", flex: "0 1 320px" }}>
            <label htmlFor="header-q" className="sr">Rechercher</label>
            <span style={{ position: "absolute", left: 14, top: 12, color: "var(--text-2)" }}><IconSearch size={19} /></span>
            <input
              id="header-q"
              name="q"
              className="input2"
              type="search"
              placeholder="Air Force, Samba, 550…"
              style={{ height: 44, paddingLeft: 42, borderRadius: 999, fontSize: 14.5 }}
            />
          </form>
          <Link href="/panier" className="ibtn">
            <IconBag size={20} />
            {badge(true)}
            <span className="sr">{label}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
