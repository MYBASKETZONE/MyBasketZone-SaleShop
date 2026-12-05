"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";

import type { CartLine } from "@/db/queries/cart";
import { cartLineStatuses, cartLots, groupPairs, MAX_PAIRS_PER_ORDER, resizeLine } from "@/lib/rules/cart";
import { formatFcfa } from "@/lib/rules/money";
import { formatSize } from "@/lib/rules/sizes";

import { choosePromoPairAction, removePromoAction, setCartQuantityAction } from "../cart-actions";
import { CheckoutFields, CheckoutForm, CheckoutMessage, CheckoutSubmit, PreorderTerms } from "../commande/checkout-form";
import { useCartBump } from "../_components/cart-count";
import { EmptyCart, PairRow, PairsCard, PairsCounter, Ticket } from "../_components/cart-lines";
import { IconChevron, IconWarning } from "../_components/icons";
import { NextSteps } from "../_components/next-steps";
import { QuantityPicker } from "../_components/quantity-picker";

import { PromoBox } from "./promo-box";
import type { AppliedPromo } from "./promo-view";
import { RemoveButton } from "./remove-button";

type SetQuantity = (sourceId: string, preorder: boolean, quantity: number) => void;
type PromoChange = { type: "choose"; itemId: string } | { type: "remove" };

function changePromo(current: AppliedPromo, change: PromoChange): AppliedPromo {
  if (change.type === "remove" || !current.view) return { view: null, itemId: null, discountFcfa: 0, label: undefined };
  const choice = current.view.choices.find((c) => c.itemId === change.itemId);
  if (!choice) return current;
  return { ...current, itemId: choice.itemId, discountFcfa: choice.discountFcfa, view: { ...current.view, choices: current.view.choices.map((c) => ({ ...c, selected: c.itemId === choice.itemId })) } };
}

function Lines({ lines, problems, totalPairs, hours, title, headerRight, errors, onQuantity }: { lines: CartLine[]; problems: Set<string>; totalPairs: number; hours: number; title?: string; headerRight?: React.ReactNode; errors: Record<string, string>; onQuantity: SetQuantity }) {
  // Les paires identiques (même pointure, ou même quota) sont réunies sur une ligne « × N ».
  const groups = groupPairs(lines, (l) => l.sourceId);
  return (
    <PairsCard title={title} headerRight={headerRight}>
      {groups.map((g, i) => {
        const l = g.items[0];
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
            action={<RemoveButton label={`Retirer ${name}`} onClick={() => onQuantity(l.sourceId, preorder, 0)} />}
            controls={
              !l.withdrawn && excess.length === 0 ? (
                <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, marginLeft: "auto" }}>
                  <QuantityPicker value={g.quantity} max={max} label={name} onChange={(next) => onQuantity(l.sourceId, preorder, next)} />
                  {errors[l.sourceId] && <span role="alert" style={{ color: "var(--error)", font: "600 13px var(--font-body)", textAlign: "right" }}>{errors[l.sourceId]}</span>}
                </span>
              ) : undefined
            }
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
                    <RemoveButton label="" withText text={!l.withdrawn && keep > 0 ? `Garder ${keep} ${keep > 1 ? "paires" : "paire"}` : "Retirer"} onClick={() => onQuantity(l.sourceId, preorder, l.withdrawn ? 0 : keep)} />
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

/** Bouton vers l'étape coordonnées. Même libellé quand il attend, pour que l'écran ne saute pas à chaque clic. */
function OrderLink({ lotKey, disabled, children }: { lotKey: string; disabled: boolean; children: React.ReactNode }) {
  const style = { width: "100%", minHeight: 58 };
  if (disabled) {
    return (
      <button type="button" className="btn btn-ink" disabled style={style}>
        {children}
        <IconChevron size={18} />
      </button>
    );
  }
  return (
    <Link href={`/commande?lot=${encodeURIComponent(lotKey)}`} className="btn btn-ink" style={style}>
      {children}
      <IconChevron size={18} />
    </Link>
  );
}

/**
 * Contenu du panier. L'affichage est OPTIMISTE (`useOptimistic`) : quantité, retrait et choix de la paire remisée se
 * voient à l'instant ; le serveur confirme ensuite et son état remplace le provisoire (retour arrière s'il refuse).
 * Tant qu'une modification est en cours, « Passer commande » attend : on ne commande jamais un panier non enregistré.
 */
export function CartView({ lines: saved, hours, applied: savedPromo }: { lines: CartLine[]; hours: number; applied: AppliedPromo }) {
  const [pending, startTransition] = useTransition();
  const [lines, resize] = useOptimistic(saved, (current, change: { sourceId: string; quantity: number }) => resizeLine(current, change.sourceId, change.quantity));
  const [promo, updatePromo] = useOptimistic(savedPromo, changePromo);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bump = useCartBump();

  const setQuantity: SetQuantity = (sourceId, preorder, quantity) => {
    setErrors({});
    startTransition(async () => {
      resize({ sourceId, quantity });
      bump(quantity - lines.filter((l) => l.sourceId === sourceId).length);
      const r = await setCartQuantityAction(sourceId, preorder, quantity).catch(() => ({ ok: false as const, message: "Connexion impossible : la modification n’a pas pu être confirmée." }));
      if (!r.ok) startTransition(() => setErrors({ [sourceId]: r.message }));
    });
  };
  const choosePromo = (itemId: string) => startTransition(async () => {
    updatePromo({ type: "choose", itemId });
    await choosePromoPairAction(itemId);
  });
  const removePromo = () => startTransition(async () => {
    updatePromo({ type: "remove" });
    await removePromoAction();
  });

  if (lines.length === 0) return <EmptyCart hours={hours} />;

  // La remise suit la paire choisie ; si on vient de retirer cette pointure, elle disparaît en attendant le serveur.
  const promoSource = saved.find((l) => l.itemId === promo.itemId)?.sourceId ?? null;
  const present = promoSource !== null && lines.some((l) => l.sourceId === promoSource);
  const applied = present ? promo : { ...promo, discountFcfa: 0, label: undefined };

  const statuses = cartLineStatuses(lines);
  const problems = new Set(lines.filter((l, i) => l.withdrawn || statuses[i] === "unavailable").map((l) => l.itemId));
  const lots = cartLots(lines);
  const shared = { totalPairs: lines.length, problems, hours, errors, onQuantity: setQuantity };

  // Précommande et stock (ou deux campagnes) : jamais dans la même commande (decisions.md). On les commande l'un après l'autre.
  if (lots.length > 1) {
    return (
      <div className="cart-grid" style={{ maxWidth: 720 }}>
        <p role="note" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "14px 16px", borderRadius: 18, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
          <IconWarning size={18} />
          Une précommande et des paires en stock ne peuvent pas être dans la même commande. Commandez d’abord une partie : le reste de votre panier est conservé.
        </p>
        <PromoBox promo={applied.view} onChoose={choosePromo} onRemove={removePromo} />
        {lots.map((lot) => {
          const lotDiscount = lot.lines.some((l) => l.sourceId === promoSource) ? applied.discountFcfa : 0;
          const lotProblem = lot.lines.some((l) => problems.has(l.itemId));
          const subtotal = lot.lines.reduce((n, l) => n + l.priceFcfa, 0) - lotDiscount;
          return (
            <section key={lot.key} aria-label={lot.label} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Lines {...shared} lines={lot.lines} title={lot.label} headerRight={<PairsCounter count={lot.lines.length} compact />} />
              <OrderLink lotKey={lot.key} disabled={lotProblem || pending}>
                {lot.kind === "preorder" ? "Commander d’abord la précommande" : "Commander les paires en stock"} · {formatFcfa(subtotal)}
              </OrderLink>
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
        <Lines {...shared} lines={lines} />
        <PromoBox promo={applied.view} onChoose={choosePromo} onRemove={removePromo} />
        <Ticket count={lines.length} subtotalFcfa={subtotal} discountFcfa={applied.discountFcfa} discountLabel={applied.label} totalFcfa={subtotal - applied.discountFcfa} />
        <OrderLink lotKey={lot.key} disabled={blocked || pending}>Passer commande</OrderLink>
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
              <Lines {...shared} lines={lines} title="Vos paires" headerRight={<PairsCounter count={lines.length} compact />} />
              <section style={{ background: "var(--surface)", borderRadius: 28, padding: 28, boxShadow: "0 1px 2px rgba(0,0,0,.05)", display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <h2 className="f-disp" style={{ fontSize: 24 }}>Vos coordonnées</h2>
                  <p style={{ color: "var(--text-2)", marginTop: 6 }}>Pas de compte à créer : votre numéro WhatsApp suffit.</p>
                </div>
                <CheckoutFields />
              </section>
            </div>
            <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <PromoBox promo={applied.view} onChoose={choosePromo} onRemove={removePromo} />
              <Ticket count={lines.length} subtotalFcfa={subtotal} discountFcfa={applied.discountFcfa} discountLabel={applied.label} totalFcfa={subtotal - applied.discountFcfa} />
              {preorder && <PreorderTerms />}
              <CheckoutMessage />
              {blocked || pending ? (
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
