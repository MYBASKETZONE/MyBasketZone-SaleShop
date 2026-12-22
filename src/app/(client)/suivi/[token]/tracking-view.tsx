import { formatFcfa } from "@/lib/rules/money";
import { groupPairs, orderPairKey } from "@/lib/rules/cart";
import { displayStatus, timeline } from "@/lib/rules/order-status";
import { maskPhone } from "@/lib/rules/phone";
import { formatDateTime, formatDay } from "@/lib/rules/time";
import { contactMessage, whatsappLink } from "@/lib/rules/whatsapp";
import type { OwnReview } from "@/db/queries/reviews";
import type { TrackedOrder } from "@/db/queries/tracking";
import { canEditReview } from "@/lib/rules/review";

import { PairRow, PairsCard, Ticket } from "../../_components/cart-lines";
import { Countdown } from "../../_components/countdown";
import { IconCheck, IconWhatsApp } from "../../_components/icons";
import { Star } from "../../_components/logo";
import { StatusChip } from "../../_components/status-chip";
import { TornEdge } from "../../_components/torn";

import { reorderAction } from "../actions";
import { confirmReceiptAction } from "../receipt";
import { ReviewSection } from "./review-section";

/** Page de suivi, sans accès aux données : reçoit la commande, le numéro WhatsApp de la boutique et l'heure. */
export function TrackingView({ order, token, shopWhatsappE164, now, review = null }: { order: TrackedOrder; token: string; shopWhatsappE164: string | null; now: Date; review?: OwnReview | null }) {
  const status = displayStatus(order.status, order.expiresAt, now);
  const wa = whatsappLink(shopWhatsappE164, contactMessage(order.reference));
  const hours = Math.round((order.expiresAt.getTime() - order.reservedAt.getTime()) / 3_600_000);
  const steps = status === "interrupted" || status === "cancelled" ? [] : timeline(status, order.isPreorder);

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />Suivi de commande
        </span>
        <h1 className="f-disp" style={{ fontSize: "clamp(26px, 8.4vw, 52px)", lineHeight: 1, letterSpacing: "-.02em", whiteSpace: "nowrap" }}>{order.reference}</h1>
        <div><StatusChip status={status} /></div>
        <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.5 }}>
          Passée le {formatDateTime(order.reservedAt)} · {order.firstName} {order.lastName.charAt(0).toUpperCase()}. · {maskPhone(order.phoneE164)}
        </p>
      </div>

      {status === "pending_payment" && (
        <>
          <Countdown reservedAt={order.reservedAt.toISOString()} expiresAt={order.expiresAt.toISOString()} nowIso={now.toISOString()} />
          <section className="on-dark" style={{ position: "relative", background: "var(--primary)", color: "#fff", borderRadius: "24px 24px 0 0", padding: "22px 20px 28px", display: "flex", flexDirection: "column", gap: 12, marginBottom: 14 }}>
            <h2 className="f-disp" style={{ fontSize: 21 }}>Pour finaliser</h2>
            <ol style={{ margin: 0, paddingLeft: 22, listStyle: "decimal", color: "var(--text-on-primary-2)", lineHeight: 1.55, display: "flex", flexDirection: "column", gap: 4 }}>
              <li>Envoyez votre référence sur WhatsApp, si ce n’est pas déjà fait.</li>
              <li>L’équipe vous indique les moyens de paiement.</li>
              <li>Réglez exactement le total officiel avant {formatDateTime(order.expiresAt).split(" à ")[1]}.</li>
            </ol>
            {wa && (
              <a href={wa} className="btn btn-wa" target="_blank" rel="noopener" style={{ background: "var(--primary-hover)" }}>
                <IconWhatsApp size={20} />
                Contacter sur WhatsApp
              </a>
            )}
            <TornEdge seed={91} amp={3.2} solid="top" placement="below" />
          </section>
        </>
      )}

      {status === "interrupted" && (
        <section style={{ background: "var(--surface)", borderRadius: 24, padding: 20, display: "flex", flexDirection: "column", gap: 12, boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <p style={{ lineHeight: 1.5 }}>Le délai de {hours} h est passé sans paiement : vos paires ont été remises en vente.</p>
          <form action={reorderAction.bind(null, token)}>
            <button type="submit" className="btn btn-ink" style={{ width: "100%" }}>Recommencer les mêmes paires</button>
          </form>
        </section>
      )}

      {status === "cancelled" && (
        <section style={{ background: "var(--surface)", borderRadius: 24, padding: 20, display: "flex", flexDirection: "column", gap: 8, boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <p style={{ lineHeight: 1.5 }}>
            Commande annulée{order.cancelledAt ? ` le ${formatDay(order.cancelledAt)}` : ""}.
            {order.refundFcfa != null && order.refundFcfa > 0 && <> Remboursement : <b>{formatFcfa(order.refundFcfa)}</b>.</>}
          </p>
        </section>
      )}

      {status === "delivered" && (
        <ReviewSection
          token={token}
          items={order.items.filter((i) => i.state === "sold").map((i) => ({ id: i.id, name: i.productName, imageUrl: i.imageUrl, sizeX10: i.sizeX10 }))}
          existing={review}
          editable={review ? canEditReview({ status: review.status, editableUntil: new Date(review.editableUntil) }, now) : true}
        />
      )}

      {steps.length > 0 && (
        <section aria-labelledby="statut-title" style={{ background: "var(--surface)", borderRadius: 24, padding: "20px 18px 18px", boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <h2 id="statut-title" style={{ font: "700 16px var(--font-body)", marginBottom: 14 }}>Statut</h2>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {steps.map((s, i) => {
              const dateText =
                s.key === "validated" ? formatDateTime(order.reservedAt)
                : s.key === "payment" && order.paidAt ? formatDateTime(order.paidAt)
                : s.key === "supplier" && order.supplierOrderedAt ? formatDateTime(order.supplierOrderedAt)
                : s.key === "arrival" && order.arrivedAt ? formatDateTime(order.arrivedAt)
                : s.key === "courier" && order.handedAt ? formatDateTime(order.handedAt)
                : s.key === "delivered" && order.deliveredAt ? formatDateTime(order.deliveredAt)
                : s.hint;
              return (
                <li key={s.key} aria-current={s.state === "current" ? "step" : undefined} style={{ display: "flex", gap: 14, position: "relative", paddingBottom: i === steps.length - 1 ? 0 : 20 }}>
                  {i < steps.length - 1 && (
                    <span aria-hidden="true" style={{ position: "absolute", left: 15, top: 34, bottom: 2, width: 0, borderLeft: s.state === "done" ? "2px solid var(--primary)" : "2px dashed rgba(0,0,0,.25)" }} />
                  )}
                  <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: "50%", flex: "none", display: "grid", placeItems: "center", background: s.state === "done" ? "var(--primary)" : s.state === "current" ? "var(--primary-soft)" : "var(--surface)", color: s.state === "done" ? "#fff" : "var(--primary)", border: s.state === "todo" ? "1.5px solid rgba(0,0,0,.25)" : s.state === "current" ? "2px solid var(--primary)" : "0" }}>
                    {s.state === "done" ? <IconCheck size={16} /> : s.state === "current" ? <svg width="12" height="12" viewBox="0 0 24 24"><path d="M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z" fill="currentColor" /></svg> : null}
                  </span>
                  <div>
                    <p style={{ font: "700 15px var(--font-body)", color: s.state === "todo" ? "var(--text-2)" : "var(--text)" }}>{s.title}</p>
                    <p style={{ fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.4, marginTop: 2 }}>{dateText}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ font: "700 16px var(--font-body)" }}>Articles</h2>
        <PairsCard>
          {groupPairs(order.items, orderPairKey).map(({ key, quantity, items: [item] }, i) => (
            <PairRow key={key} imageUrl={item.imageUrl} brand={item.brand} name={item.productName} sizeX10={item.sizeX10} priceFcfa={item.unitPriceFcfa} quantity={quantity} seed={50 + i * 9} />
          ))}
        </PairsCard>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ font: "700 16px var(--font-body)" }}>Montant officiel</h2>
        <Ticket
          count={order.items.length}
          subtotalFcfa={order.subtotalFcfa}
          discountFcfa={order.discountFcfa}
          totalFcfa={order.totalFcfa}
          note="Ce montant fait foi, quel que soit le texte du message WhatsApp."
        />
      </section>

      {(status === "pending_payment" || status === "paid" || status === "handed_to_courier") && (
        <form action={confirmReceiptAction.bind(null, token)} style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
          <button type="submit" className={status === "handed_to_courier" ? "btn btn-ink" : "btn btn-light"} disabled={status !== "handed_to_courier"} style={{ width: "100%" }}>
            <IconCheck size={18} />
            J’ai reçu ma commande
          </button>
          {status !== "handed_to_courier" && <p style={{ fontSize: 13.5, color: "var(--text-2)" }}>Disponible dès que le colis est remis au livreur.</p>}
        </form>
      )}
    </>
  );
}
