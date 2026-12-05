import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getCartLines, getCartPromo } from "@/db/queries/cart";
import { getShopInfo } from "@/db/queries/shop";
import { readCartTokenHash } from "@/lib/client-cookies";

import { IconChevronLeft } from "../_components/icons";
import { Star } from "../_components/logo";

import { CartView } from "./cart-view";
import { promoForLines } from "./promo-view";

export const metadata: Metadata = { title: "Panier", robots: { index: false } };

function Skeleton() {
  return (
    <div style={{ display: "grid", gap: 16 }} aria-hidden="true">
      <div className="skel" style={{ height: 52 }} />
      <div className="skel" style={{ height: 240 }} />
      <div className="skel" style={{ height: 200 }} />
    </div>
  );
}

async function Cart() {
  const tokenHash = await readCartTokenHash();
  const [lines, shop, cartPromo] = await Promise.all([getCartLines(tokenHash), getShopInfo(), getCartPromo(tokenHash)]);
  return <CartView lines={lines} hours={shop.reservationHours} applied={promoForLines(cartPromo, lines, new Date())} />;
}

export default function CartPage() {
  return (
    <div className="wrap" style={{ paddingTop: 6, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 16 }}>
      <Link href="/catalogue" className="hide-d" style={{ display: "flex", alignItems: "center", gap: 4, minHeight: 44, font: "600 14.5px var(--font-body)", margin: "0 -4px" }}>
        <IconChevronLeft size={18} />
        Catalogue
      </Link>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 12 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />
          <span className="hide-d">Panier</span>
          <span className="hide-m">Commande</span>
        </span>
        <h1 className="f-disp page-title">
          <span className="hide-d">Vos paires</span>
          <span className="hide-m">Panier &amp; coordonnées</span>
        </h1>
      </div>
      <Suspense fallback={<Skeleton />}>
        <Cart />
      </Suspense>
    </div>
  );
}
