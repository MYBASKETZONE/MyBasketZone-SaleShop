import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCartLines, getCartPromo } from "@/db/queries/cart";
import { getShopInfo } from "@/db/queries/shop";
import { readCartTokenHash } from "@/lib/client-cookies";
import { cartLineStatuses, cartLots, groupPairs, pickLot } from "@/lib/rules/cart";
import { thumbnailUrl } from "@/lib/rules/catalog";
import { formatFcfa } from "@/lib/rules/money";

import { IconChevronLeft } from "../_components/icons";
import { Star } from "../_components/logo";
import { NextSteps } from "../_components/next-steps";
import { TornPhoto } from "../_components/torn";

import { promoForLines } from "../panier/promo-view";

import { CheckoutFields, CheckoutForm, CheckoutMessage, CheckoutSubmit, PreorderTerms } from "./checkout-form";

export const metadata: Metadata = { title: "Vos coordonnées", robots: { index: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Checkout({ searchParams }: { searchParams: SearchParams }) {
  const { lot: requested } = await searchParams;
  const lotParam = typeof requested === "string" ? requested : null;
  const tokenHash = await readCartTokenHash();
  const [allLines, shop, cartPromo] = await Promise.all([getCartLines(tokenHash), getShopInfo(), getCartPromo(tokenHash)]);
  if (allLines.length === 0) redirect("/panier");
  const statuses = cartLineStatuses(allLines);
  const lots = cartLots(allLines);
  const lot = pickLot(lots, lotParam)!;
  const problemIds = new Set(allLines.filter((l, i) => l.withdrawn || statuses[i] === "unavailable").map((l) => l.itemId));
  const lines = lot.lines;
  if (lines.some((l) => problemIds.has(l.itemId))) redirect("/panier");
  const applied = promoForLines(cartPromo, lines, new Date());
  const total = lines.reduce((sum, l) => sum + l.priceFcfa, 0) - applied.discountFcfa;

  return (
    <CheckoutForm lot={lot.key}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 640 }}>
        <section style={{ background: "var(--surface)", borderRadius: 28, padding: "22px 18px 24px", boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <CheckoutFields />
        </section>

        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 16px", background: "var(--surface)", borderRadius: 24, boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <div style={{ display: "flex", flex: "none", paddingRight: 8 }}>
            {groupPairs(lines, (x) => x.sourceId).map(({ items: [l] }, i) => (
              <span key={l.itemId} style={{ marginLeft: i === 0 ? 0 : -22, position: "relative", zIndex: 3 - i }}>
                <TornPhoto src={l.imageUrl && thumbnailUrl(l.imageUrl, 160)} alt="" width={54} height={42} seed={40 + i * 5} rotate={i % 2 === 0 ? -6 : 4} />
              </span>
            ))}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 13, color: "var(--text-2)" }}>{lines.length} {lines.length > 1 ? "paires" : "paire"}{applied.discountFcfa > 0 ? ` · ${applied.label} −${formatFcfa(applied.discountFcfa)}` : ""}</p>
            <p className="f-disp" style={{ fontSize: 18 }}>{formatFcfa(total)}</p>
          </div>
          <Link href="/panier" className="ulink">Modifier</Link>
        </div>

        {lot.kind === "preorder" && <PreorderTerms />}
        <NextSteps hours={shop.reservationHours} />
        <CheckoutMessage />
        <CheckoutSubmit />
        <p style={{ textAlign: "center", fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.5 }}>
          Votre numéro sert uniquement à traiter votre commande.
        </p>
      </div>
    </CheckoutForm>
  );
}

export default function CheckoutPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="wrap" style={{ paddingTop: 6, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 16 }}>
      <Link href="/panier" style={{ display: "flex", alignItems: "center", gap: 4, minHeight: 44, font: "600 14.5px var(--font-body)", margin: "0 -4px" }}>
        <IconChevronLeft size={18} />
        Panier
      </Link>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />
          Dernière étape
        </span>
        <h1 className="f-disp page-title">Vos coordonnées</h1>
        <p style={{ color: "var(--text-2)", lineHeight: 1.45 }}>Pas de compte à créer : votre numéro WhatsApp suffit.</p>
      </div>
      <Suspense fallback={<div className="skel" style={{ height: 320, maxWidth: 640 }} aria-hidden="true" />}>
        <Checkout searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
