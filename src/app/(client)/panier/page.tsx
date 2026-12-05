import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { type CartLine, getCartLines, getCartPromo } from "@/db/queries/cart";
import { getShopInfo } from "@/db/queries/shop";
import { readCartTokenHash } from "@/lib/client-cookies";
import { cartLineStatuses, cartLots, groupPairs, MAX_PAIRS_PER_ORDER } from "@/lib/rules/cart";
import { formatFcfa } from "@/lib/rules/money";
import { formatSize } from "@/lib/rules/sizes";

import { CheckoutFields, CheckoutForm, CheckoutMessage, CheckoutSubmit, PreorderTerms } from "../commande/checkout-form";
import { EmptyCart, PairRow, PairsCard, PairsCounter, Ticket } from "../_components/cart-lines";
import { IconChevron, IconChevronLeft, IconWarning } from "../_components/icons";
import { Star } from "../_components/logo";
import { NextSteps } from "../_components/next-steps";

import { PromoBox } from "./promo-box";
import { promoForLines } from "./promo-view";
import { CartQuantity, RemoveButton } from "./remove-button";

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

function Lines({ lines, problems, totalPairs, hours, title, headerRight }: { lines: CartLine[]; problems: Set<string>; totalPairs: number; hours: number; title?: string; headerRight?: React.ReactNode }) {
  // Les paires identiques (même pointure, ou même quota) sont réunies sur une ligne « × N ».
  const groups = groupPairs(lines, (l) => l.sourceId);
  return (
    <PairsCard title={title} headerRight={headerRight}>
      {groups.map((g, i) => {
        const l = g.items[0];
        const ids = g.items.map((x) => x.itemId);
        const excess = g.items.filter((x) => problems.has(x.itemId)).map((x) => x.itemId);
        const preorder = l.quotaId !== null;
        const keep = g.quantity - excess.length;
        const name = `${l.name}, pointure ${formatSize(l.sizeX10)}`;
        // On peut monter jusqu'au disponible de la pointure, sans dépasser 3 paires pour tout le panier.
        const max = Math.max(g.quantity, Math.min(l.available, g.quantity + MAX_PAIRS_PER_ORDER - totalPairs));
        return (
          <PairRow
            key={g.key}
            imageUrl={l.imageUrl}
            brand={l.brand}
            name={l.name}
            sizeX10={l.sizeX10}
            priceFcfa={l.priceFcfa}
            oldPriceFcfa={l.regularPriceFcfa}
            tag={preorder ? "Précommande" : undefined}
            quantity={g.quantity}
            seed={20 + i * 7}
            action={<RemoveButton itemIds={ids} label={`Retirer ${name}`} />}
            controls={!l.withdrawn && excess.length === 0 ? <CartQuantity itemIds={ids} sourceId={l.sourceId} preorder={preorder} max={max} label={name} /> : undefined}
            note={
              excess.length > 0 && (
                <div role="alert" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <p style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 14px", borderRadius: 14, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 13.5px var(--font-body)", lineHeight: 1.45 }}>
                    <IconWarning size={18} />
                    {l.withdrawn
                      ? preorder ? "Cette campagne n’est plus ouverte aux réservations." : "Cette paire n’est plus en vente."
                      : keep > 0
                        ? `Il ne reste que ${keep} ${keep > 1 ? "paires" : "paire"} en pointure ${formatSize(l.sizeX10)}.`
                        : preorder
                          ? `Le quota de la pointure ${formatSize(l.sizeX10)} est atteint. Une réservation non payée peut se libérer d’ici ${hours} h.`
                          : `La pointure ${formatSize(l.sizeX10)} vient d’être réservée par un autre client. Elle peut se libérer d’ici ${hours} h.`}
                  </p>
                  <div style={{ display: "flex", gap: 8 }}>
                    {!l.withdrawn && keep === 0 && (
                      <Link href={l.campaign ? `/precommande/${l.campaign.slug}` : `/produit/${l.slug}`} className="btn btn-ink" style={{ flex: 2, minHeight: 52 }}>Changer de pointure</Link>
                    )}
                    <RemoveButton itemIds={l.withdrawn ? ids : excess} label="" withText text={!l.withdrawn && keep > 0 ? `Garder ${keep} ${keep > 1 ? "paires" : "paire"}` : "Retirer"} />
                  </div>
                </div>
              )
            }
          />
        );
      })}
    </PairsCard>
  );
}

async function Cart() {
  const tokenHash = await readCartTokenHash();
  const [lines, shop, cartPromo] = await Promise.all([getCartLines(tokenHash), getShopInfo(), getCartPromo(tokenHash)]);
  if (lines.length === 0) return <EmptyCart hours={shop.reservationHours} />;
  const applied = promoForLines(cartPromo, lines, new Date());

  const statuses = cartLineStatuses(lines);
  const problems = new Set(lines.filter((l, i) => l.withdrawn || statuses[i] === "unavailable").map((l) => l.itemId));
  const hours = shop.reservationHours;
  const lots = cartLots(lines);

  // Précommande et stock (ou deux campagnes) : jamais dans la même commande (decisions.md). On les commande l'un après l'autre.
  if (lots.length > 1) {
    return (
      <div className="cart-grid" style={{ maxWidth: 720 }}>
        <p role="note" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "14px 16px", borderRadius: 18, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
          <IconWarning size={18} />
          Une précommande et des paires en stock ne peuvent pas être dans la même commande. Commandez d’abord une partie : le reste de votre panier est conservé.
        </p>
        <PromoBox promo={applied.view} />
        {lots.map((lot) => {
          const lotDiscount = lot.lines.some((l) => l.itemId === applied.itemId) ? applied.discountFcfa : 0;
          const lotProblem = lot.lines.some((l) => problems.has(l.itemId));
          const subtotal = lot.lines.reduce((n, l) => n + l.priceFcfa, 0) - lotDiscount;
          return (
            <section key={lot.key} aria-label={lot.label} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Lines lines={lot.lines} totalPairs={lines.length} problems={problems} hours={hours} title={lot.label} headerRight={<PairsCounter count={lot.lines.length} compact />} />
              {lotProblem ? (
                <button type="button" className="btn btn-ink" disabled style={{ width: "100%", minHeight: 58 }}>Commander cette partie</button>
              ) : (
                <Link href={`/commande?lot=${encodeURIComponent(lot.key)}`} className="btn btn-ink" style={{ width: "100%", minHeight: 58 }}>
                  {lot.kind === "preorder" ? "Commander d’abord la précommande" : "Commander les paires en stock"} · {formatFcfa(subtotal)}
                  <IconChevron size={18} />
                </Link>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  const lot = lots[0];
  const blocked = problems.size > 0;
  const subtotal = lines.reduce((sum, l) => sum + l.priceFcfa, 0);
  const preorder = lot.kind === "preorder";

  return (
    <>
      {/* Mobile : le panier, puis « Passer commande » vers l'étape coordonnées */}
      <div className="hide-d cart-grid">
        <PairsCounter count={lines.length} />
        <Lines lines={lines} totalPairs={lines.length} problems={problems} hours={hours} />
        <PromoBox promo={applied.view} />
        <Ticket count={lines.length} subtotalFcfa={subtotal} discountFcfa={applied.discountFcfa} discountLabel={applied.label} totalFcfa={subtotal - applied.discountFcfa} />
        {blocked ? (
          <button type="button" className="btn btn-ink" disabled style={{ width: "100%", minHeight: 58 }}>Passer commande</button>
        ) : (
          <Link href={`/commande?lot=${encodeURIComponent(lot.key)}`} className="btn btn-ink" style={{ width: "100%", minHeight: 58 }}>
            Passer commande
            <IconChevron size={18} />
          </Link>
        )}
        <p style={{ textAlign: "center", fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.5 }}>
          Vos paires seront réservées {hours} h après validation.
          <br />
          Le panier reste enregistré si vous fermez l’app.
        </p>
      </div>

      {/* Desktop : panier et coordonnées sur une seule page */}
      <div className="hide-m">
        <CheckoutForm lot={lot.key}>
          <div className="cart-grid">
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              <Lines lines={lines} totalPairs={lines.length} problems={problems} hours={hours} title="Vos paires" headerRight={<PairsCounter count={lines.length} compact />} />
              <section style={{ background: "var(--surface)", borderRadius: 28, padding: 28, boxShadow: "0 1px 2px rgba(0,0,0,.05)", display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <h2 className="f-disp" style={{ fontSize: 24 }}>Vos coordonnées</h2>
                  <p style={{ color: "var(--text-2)", marginTop: 6 }}>Pas de compte à créer : votre numéro WhatsApp suffit.</p>
                </div>
                <CheckoutFields />
              </section>
            </div>
            <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <PromoBox promo={applied.view} />
              <Ticket count={lines.length} subtotalFcfa={subtotal} discountFcfa={applied.discountFcfa} discountLabel={applied.label} totalFcfa={subtotal - applied.discountFcfa} />
              {preorder && <PreorderTerms />}
              <CheckoutMessage />
              {blocked ? (
                <button type="button" className="btn btn-wa" disabled style={{ width: "100%", minHeight: 58 }}>Réserver et ouvrir WhatsApp</button>
              ) : (
                <CheckoutSubmit />
              )}
              <p style={{ textAlign: "center", fontSize: 13, color: "var(--text-2)" }}>Votre numéro sert uniquement à traiter votre commande.</p>
              <NextSteps hours={hours} />
            </aside>
          </div>
        </CheckoutForm>
      </div>
    </>
  );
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
