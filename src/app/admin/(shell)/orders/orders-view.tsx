"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useSyncExternalStore, useTransition } from "react";

import type { ExchangeProduct, OrderDetail, OrderListRow } from "@/db/queries/orders-admin";
import { carriedDiscount, diffText, promoFollows } from "@/lib/rules/exchange";
import { formatFcfa } from "@/lib/rules/money";
import { describeEvent } from "@/lib/rules/order-events";
import { availableActions, CANCEL_REASON_LABELS, type CancelReason, marginPercent, refundLedger, replyMessage, validateCancellation } from "@/lib/rules/order-flow";
import { STATUS_LABEL, type StoredStatus, timeline } from "@/lib/rules/order-status";
import { type OrderFilter, FILTER_LABELS, filterCounts, headline, KANBAN_COLUMNS, kanbanColumnOf, matchesFilter, matchesSearch, shownStatus } from "@/lib/rules/orders-list";
import { formatDateTime, formatDay, formatTime } from "@/lib/rules/time";
import { pairLines } from "@/lib/rules/cart";
import { arrivalMessage, whatsappLink } from "@/lib/rules/whatsapp";
import { formatSize } from "@/lib/rules/sizes";

import { Icon } from "../../_components/icons";

import {
  cancelOrderAction,
  correctPhoneAction,
  exchangeItemAction,
  handOverAction,
  markArrivedAction,
  markDeliveredAction,
  orderFromSupplierAction,
  releaseItemAction,
  setContactVerifiedAction,
  validatePaymentAction,
} from "./actions";
import "./orders.css";

// Horloge partagée : une mise à jour par seconde suffit au minuteur (l'écran reste sobre).
let tick = 0;
function subscribe(onChange: () => void) {
  tick = Date.now();
  const timer = setInterval(() => {
    tick = Date.now();
    onChange();
  }, 1000);
  return () => clearInterval(timer);
}
function useNow(serverNow: number): Date {
  const value = useSyncExternalStore(subscribe, () => tick, () => serverNow);
  return new Date(value || serverNow);
}

const noopSubscribe = () => () => {};

const BADGE: Record<StoredStatus, string> = {
  pending_payment: "badge st-attente",
  paid: "badge st-payee",
  ordered_from_supplier: "badge st-fournisseur",
  arrived: "badge st-arrivee",
  handed_to_courier: "badge st-livreur",
  delivered: "badge st-livree",
  interrupted: "badge st-interrompue",
  cancelled: "badge st-annulee",
};

/** « 6 h 42 » au-delà d'une heure, « 38:18 » en dessous (orange sous 1 h). */
function timerText(expiresAt: string, now: Date): { text: string; cls: string } {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return { text: "Expirée", cls: "timer timer-exp" };
  const s = Math.floor(ms / 1000);
  if (s >= 3600) return { text: `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`, cls: "timer" };
  return { text: `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`, cls: "timer timer-urgent" };
}

type Props = {
  orders: OrderListRow[];
  detail: OrderDetail | null;
  selectedId: string | null;
  serverNow: number;
  canProcess: boolean;
  canCancel: boolean;
  canExchange: boolean;
  exchangeOptions: ExchangeProduct[];
  canSeeCost: boolean;
  reservationHours: number;
  paymentInstructions: string | null;
};

export function OrdersView({ orders, detail, selectedId, serverNow, canProcess, canCancel, canExchange, exchangeOptions, canSeeCost, reservationHours, paymentInstructions }: Props) {
  const now = useNow(serverNow);
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "kanban">("list");
  const router = useRouter();
  const counts = filterCounts(orders, now);
  const rows = orders.filter((o) => matchesFilter(o, filter, now) && matchesSearch(o, query));
  const filters = (Object.keys(FILTER_LABELS) as OrderFilter[]).filter((f) => f !== "courier3d" || counts.courier3d > 0 || filter === f);

  return (
    <div className={`ord${selectedId ? " has-sel" : ""}`}>
      {/* Le titre « Commandes » est celui de la coque (shell-frame) : ici, seulement le résumé du jour. */}
      <div className="head-row">
        <p className="ov" style={{ margin: 0 }}>{headline(orders, now)}</p>
        {/* Le Kanban n'existe pas sur la maquette mobile : la bascule n'apparaît qu'à partir de 900 px. */}
        <div className="seg view-seg" role="group" aria-label="Vue">
          <button type="button" className={view === "list" ? "on" : ""} aria-pressed={view === "list"} onClick={() => setView("list")}>Liste</button>
          <button type="button" className={view === "kanban" ? "on" : ""} aria-pressed={view === "kanban"} onClick={() => setView("kanban")}>Kanban</button>
        </div>
      </div>

      {view === "kanban" && (
        <Kanban
          orders={orders}
          now={now}
          onOpen={(id) => {
            setView("list");
            setFilter("all");
            setQuery("");
            router.push(`/admin/orders?c=${id}`, { scroll: false });
          }}
        />
      )}

      <div className="split" hidden={view === "kanban"}>
        <section className="lpane" aria-label="Liste des commandes">
          <input className="input" type="search" aria-label="Rechercher une commande" placeholder="Référence, nom ou numéro" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="filters" role="group" aria-label="Filtres">
            {filters.map((f) => (
              <button key={f} type="button" className={`pill${filter === f ? " on" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {FILTER_LABELS[f]}
                <span className="n">{counts[f]}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {rows.map((o) => {
              const status = shownStatus(o, now);
              const timer = status === "pending_payment" ? timerText(o.expiresAt, now) : null;
              return (
                <Link key={o.id} href={`/admin/orders?c=${o.id}`} className={`orow${o.id === selectedId ? " cur" : ""}`} aria-current={o.id === selectedId ? "true" : undefined} scroll={false}>
                  <span className="l1">
                    <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <strong style={{ fontWeight: 600 }}>{o.reference}</strong>
                      {o.isPreorder && <span className="badge st-livreur" style={{ height: 20, fontSize: 11, padding: "0 8px" }}>Précommande</span>}
                    </span>
                    {timer && <span className={timer.cls}>{timer.text}</span>}
                  </span>
                  <span className="l2">
                    <span className="muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customerName}</span>
                    <strong style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{formatFcfa(o.totalFcfa)}</strong>
                  </span>
                  <span className="l3">
                    <span className={BADGE[status]} style={{ height: 22, fontSize: 11 }}><span className="dot" />{STATUS_LABEL[status]}</span>
                    {status === "pending_payment" && (
                      <span style={{ fontSize: 12, fontWeight: 500, color: o.contactVerified ? "var(--olive)" : "var(--ink-3)" }}>
                        {o.contactVerified ? "✓ Contact vérifié" : "Contact à vérifier"}
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
            {rows.length === 0 && (
              <div className="card" style={{ padding: "32px 16px", textAlign: "center", display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
                <strong style={{ fontWeight: 600 }}>{orders.length === 0 ? "Aucune commande pour le moment" : "Aucune commande ne correspond"}</strong>
                {orders.length > 0 && (
                  <>
                    <span className="faint" style={{ fontSize: 13 }}>Vérifiez la référence ou essayez les 4 derniers chiffres du numéro.</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setFilter("all"); setQuery(""); }}>Effacer les filtres</button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="dpane card" aria-label={detail ? `Détail de la commande ${detail.reference}` : "Détail de la commande"}>
          {detail ? (
            <Detail key={detail.id} d={detail} now={now} canProcess={canProcess} canCancel={canCancel} canExchange={canExchange} exchangeOptions={exchangeOptions} canSeeCost={canSeeCost} reservationHours={reservationHours} paymentInstructions={paymentInstructions} />
          ) : (
            <div style={{ padding: "64px 24px", textAlign: "center", color: "var(--ink-3)" }}>
              {selectedId ? "Cette commande est introuvable." : "Choisissez une commande dans la liste."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

type Confirm = null | { kind: "pay" | "supplier" | "arrived" | "handOver" | "deliver" | "release"; itemId?: string };

function Detail({ d, now, canProcess, canCancel, canExchange, exchangeOptions, canSeeCost, reservationHours, paymentInstructions }: { d: OrderDetail; now: Date; canProcess: boolean; canCancel: boolean; canExchange: boolean; exchangeOptions: ExchangeProduct[]; canSeeCost: boolean; reservationHours: number; paymentInstructions: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // « Contact vérifié » se coche à l'instant (simple repère, sans effet sur l'argent ni le stock).
  const [, startContact] = useTransition();
  const [contactVerified, showContact] = useOptimistic(!!d.contactVerifiedAt);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [panel, setPanel] = useState<null | "cancel" | "exchange" | "phone">(null);
  const [cancelStart, setCancelStart] = useState<CancelReason>("customer");

  const status = shownStatus({ status: d.status, expiresAt: d.expiresAt }, now);
  const actions = availableActions(status, d.isPreorder);
  const expiredButPayable = status === "interrupted" && d.interruptedReason === "expired";
  const customerName = `${d.firstName} ${d.lastName.charAt(0).toUpperCase()}.`;
  const timer = status === "pending_payment" ? timerText(d.expiresAt, now) : null;
  const liveItems = d.items.filter((i) => i.state !== "released" && i.state !== "exchanged");
  const cost = liveItems.reduce((s, i) => s + i.unitCostFcfa, 0);

  function run(fn: () => Promise<{ ok: true } | { ok: false; message: string }>, success: string) {
    setMessage(null);
    start(async () => {
      const r = await fn();
      setConfirm(null);
      if (r.ok) {
        setPanel(null);
        setMessage({ kind: "ok", text: success });
        router.refresh();
      } else setMessage({ kind: "error", text: r.message });
    });
  }

  function toggleContact() {
    const next = !contactVerified;
    setMessage(null);
    startContact(async () => {
      showContact(next);
      const r = await setContactVerifiedAction(d.id, next).catch(() => ({ ok: false as const, message: "Connexion impossible : la modification n’a pas pu être confirmée." }));
      startContact(() => setMessage(r.ok ? { kind: "ok", text: next ? "Contact vérifié." : "« Contact vérifié » retiré." } : { kind: "error", text: r.message }));
      if (r.ok) router.refresh();
    });
  }

  // Le domaine n'est connu que dans le navigateur : première valeur vide côté serveur, pas d'écart d'hydratation.
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  const trackingUrl = `${origin}/suivi/${d.trackingToken}`;
  const reply = replyMessage({
    firstName: d.firstName,
    reference: d.reference,
    totalFcfa: d.totalFcfa,
    discountLabel: d.discountFcfa > 0 ? "remise incluse" : undefined,
    expiresAtLabel: formatTime(new Date(d.expiresAt)),
    trackingUrl,
    paymentInstructions,
    preorder: d.campaign ? { campaignName: d.campaign.name, endsLabel: formatDay(new Date(d.campaign.endsAt)) } : null,
  });
  const arrival = arrivalMessage({ firstName: d.firstName, reference: d.reference, pairs: pairLines(liveItems), trackingUrl });
  const copy = async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ kind: "ok", text: ok });
    } catch {
      setMessage({ kind: "error", text: "Copie impossible : sélectionnez le texte à la main." });
    }
  };

  const steps = status === "interrupted" || status === "cancelled" ? null : timeline(status, d.isPreorder);
  const confirmText: Record<NonNullable<Confirm>["kind"], { title: string; detail: string; yes: string }> = {
    pay: { title: `Valider le paiement de ${formatFcfa(d.totalFcfa)} ?`, detail: "Les paires sont retirées du stock définitivement et la vente est inscrite au chiffre d’affaires.", yes: "Valider le paiement" },
    supplier: { title: "Commandée chez le fournisseur ?", detail: "Le client voit « Commandée chez le fournisseur » sur sa page de suivi. À faire une fois la commande d’achat passée.", yes: "Confirmer la commande" },
    arrived: { title: "Arrivée en boutique ?", detail: "Vérifiez modèle et pointure. Un écart se règle avec le client sur WhatsApp, puis par un échange ou une annulation.", yes: "Pointer l’arrivée" },
    handOver: { title: "Colis remis au livreur ?", detail: "Le client voit « Remise au livreur » sur sa page de suivi.", yes: "Confirmer la remise" },
    deliver: { title: "Commande livrée ?", detail: "Cela ouvre le formulaire d’avis au client.", yes: "Marquer livrée" },
    release: { title: "Libérer cette paire ?", detail: "Elle retourne en stock tout de suite. Si c’est la dernière, la commande est interrompue.", yes: "Libérer" },
  };

  return (
    <>
      <div className="dhead">
        <Link href="/admin/orders" className="btn btn-ghost btn-sm back" style={{ alignSelf: "flex-start" }}><Icon name="back" small />Commandes</Link>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h2 className="disp" style={{ margin: 0, fontSize: 26, lineHeight: "32px" }}>{d.reference}</h2>
              <span className={BADGE[status]}><span className="dot" />{STATUS_LABEL[status]}</span>
              {d.isPreorder && <span className="badge st-livreur">Précommande</span>}
              {d.exchangeCount > 0 && <span className="badge st-echange">{d.exchangeCount > 1 ? `${d.exchangeCount} échanges` : "Échange enregistré"}</span>}
              {status === "pending_payment" && contactVerified && <span className="badge badge-verif"><Icon name="check" small />Contact vérifié</span>}
            </div>
            <span className="faint" style={{ fontSize: 13 }}>Validée le {formatDateTime(new Date(d.reservedAt))}{status === "pending_payment" ? ` · réservée ${reservationHours} h` : ""}</span>
          </div>
          {timer && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
              <span className="ov">Réservation</span>
              <span className={timer.cls} style={{ height: 36, padding: "0 12px", fontSize: 18, borderRadius: 10 }}>{timer.text}</span>
              <span className="faint" style={{ fontSize: 12 }}>expire à {formatTime(new Date(d.expiresAt))}</span>
            </div>
          )}
        </div>

        <div role="status" aria-live="polite">
          {message && (
            <div className={`note${message.kind === "error" ? " warn" : ""}`}>{message.text}</div>
          )}
        </div>

        {(canProcess || canExchange) && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {canProcess && actions.pay && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setConfirm({ kind: "pay" })}><Icon name="check" small />Valider le paiement</button>}
            {canProcess && actions.orderFromSupplier && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setConfirm({ kind: "supplier" })}>Commandée chez le fournisseur</button>}
            {canProcess && actions.markArrived && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setConfirm({ kind: "arrived" })}>Arrivée en boutique</button>}
            {canProcess && actions.handOver && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setConfirm({ kind: "handOver" })}>Remise au livreur</button>}
            {canProcess && actions.deliver && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setConfirm({ kind: "deliver" })}>Livrée</button>}
            {canProcess && actions.verifyContact && (
              <button type="button" className="btn btn-secondary" aria-pressed={contactVerified} disabled={pending} onClick={toggleContact}>
                <Icon name="check" small />{contactVerified ? "Contact vérifié" : "Marquer le contact vérifié"}
              </button>
            )}
            {canProcess && status === "pending_payment" && <button type="button" className="btn btn-secondary" onClick={() => copy(reply, "Message copié.")}>Copier le message</button>}
            {canExchange && actions.exchange && (
              <button type="button" className="btn btn-secondary" disabled={pending} aria-pressed={panel === "exchange"} onClick={() => { setPanel(panel === "exchange" ? null : "exchange"); setConfirm(null); }}>
                <Icon name="swap" small />Échange…
              </button>
            )}
            {canCancel && actions.cancel && <button type="button" className="btn btn-danger-ghost" disabled={pending} onClick={() => { setCancelStart("customer"); setPanel("cancel"); setConfirm(null); }}>Annuler et rembourser…</button>}
          </div>
        )}

        {confirm && (
          <div className="confirm" role="alertdialog" aria-label={confirmText[confirm.kind].title}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
              <strong style={{ fontWeight: 600 }}>{confirmText[confirm.kind].title}</strong>
              <span className="muted" style={{ fontSize: 13 }}>{confirmText[confirm.kind].detail}</span>
              {confirm.kind === "pay" && (expiredButPayable || (timer && timer.text === "Expirée")) && (
                <span style={{ fontSize: 13, color: "var(--signal-ink)", fontWeight: 500 }}>La réservation a expiré : le paiement ne passe que si les paires sont encore libres.</span>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>Retour</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending}
                onClick={() => {
                  if (confirm.kind === "pay") run(() => validatePaymentAction(d.id), "Paiement validé.");
                  if (confirm.kind === "supplier") run(() => orderFromSupplierAction(d.id), "Commande fournisseur enregistrée.");
                  if (confirm.kind === "arrived") run(() => markArrivedAction(d.id), "Arrivée en boutique enregistrée.");
                  if (confirm.kind === "handOver") run(() => handOverAction(d.id), "Remise au livreur enregistrée.");
                  if (confirm.kind === "deliver") run(() => markDeliveredAction(d.id), "Livraison enregistrée.");
                  if (confirm.kind === "release" && confirm.itemId) run(() => releaseItemAction(d.id, confirm.itemId), "Paire libérée.");
                }}
              >
                {pending ? "…" : confirmText[confirm.kind].yes}
              </button>
            </div>
          </div>
        )}

        {panel === "exchange" && canExchange && (
          <ExchangePanel
            d={d}
            options={exchangeOptions}
            pending={pending}
            canCancel={canCancel}
            onClose={() => setPanel(null)}
            onImpossible={() => { setCancelStart("exchange_impossible"); setPanel("cancel"); }}
            onSubmit={(input, diff) => run(() => exchangeItemAction({ orderId: d.id, ...input }), diff > 0 ? `Échange enregistré · reste à payer ${formatFcfa(diff)}.` : diff < 0 ? `Échange enregistré · à rembourser ${formatFcfa(-diff)}.` : "Échange enregistré · sans écart de prix.")}
          />
        )}

        {panel === "cancel" && <CancelPanel d={d} pending={pending} initialReason={cancelStart} onClose={() => setPanel(null)} onSubmit={(input) => run(() => cancelOrderAction({ orderId: d.id, ...input }), "Commande annulée et remboursement enregistré.")} />}

        {steps ? (
          <ol className="steps" aria-label="Progression de la commande" style={{ ["--cols" as string]: steps.length }}>
            {steps.map((s, i) => {
              const when = s.key === "validated" ? formatDateTime(new Date(d.reservedAt)) : s.key === "payment" && d.paidAt ? formatDateTime(new Date(d.paidAt)) : s.key === "supplier" && d.supplierOrderedAt ? formatDateTime(new Date(d.supplierOrderedAt)) : s.key === "arrival" && d.arrivedAt ? formatDateTime(new Date(d.arrivedAt)) : s.key === "courier" && d.handedAt ? formatDateTime(new Date(d.handedAt)) : s.key === "delivered" && d.deliveredAt ? formatDateTime(new Date(d.deliveredAt)) : s.hint;
              return (
                <li key={s.key} className="step" aria-current={s.state === "current" ? "step" : undefined}>
                  <div className="step-t">
                    <span className={s.state === "done" ? "step-n" : "step-n"} style={{ background: s.state === "done" ? "var(--ink)" : s.state === "current" ? "var(--acid)" : "var(--surface)", color: s.state === "done" ? "var(--surface)" : "var(--ink)", border: s.state === "todo" ? "1px solid var(--line-2)" : "1px solid var(--ink)", display: "grid", placeItems: "center", width: 28, height: 28, borderRadius: "50%", fontSize: 12, fontWeight: 600 }}>
                      {s.state === "done" ? <Icon name="check" small /> : i + 1}
                    </span>
                    <span className={`step-l${s.state === "done" ? " on" : ""}`} />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", paddingRight: 8 }}>
                    <strong style={{ fontWeight: 600, fontSize: 13, color: s.state === "todo" ? "var(--ink-3)" : "var(--ink)" }}>{s.title}</strong>
                    <span className="faint" style={{ fontSize: 12 }}>{when}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="note">
            {status === "cancelled"
              ? `Commande annulée${d.cancelledAt ? ` le ${formatDateTime(new Date(d.cancelledAt))}` : ""}${d.cancellation ? ` · ${CANCEL_REASON_LABELS[d.cancellation.reason as CancelReason] ?? d.cancellation.reason} · remboursement ${formatFcfa(d.cancellation.refundFcfa)}` : ""}.`
              : d.interruptedReason === "manual"
                ? "Commande interrompue : paires libérées à la main."
                : "Réservation expirée sans paiement : les paires ont été remises en vente."}
          </div>
        )}
      </div>

      <div className="dbody">
        <div className="col">
          <section>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <h3 className="disp" style={{ margin: 0, fontSize: 17 }}>Articles</h3>
              <span className="faint" style={{ fontSize: 13 }}>{liveItems.length} {liveItems.length > 1 ? "paires" : "paire"} · 3 maximum par commande</span>
            </div>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {d.items.map((i) => (
                <li key={i.id} className={`item${i.state === "released" || i.state === "exchanged" ? " gone" : ""}`}>
                  <span className="thumb" aria-hidden="true" style={i.imageUrl ? { backgroundImage: `url(${i.imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined} />
                  <div className="i-main" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <strong style={{ fontWeight: 600 }}>{i.productName}</strong>
                    <span className="faint" style={{ fontSize: 13 }}>EU {formatSize(i.sizeX10)}{i.state === "released" ? " · libérée" : i.state === "exchanged" ? " · échangée" : i.replacesItemId ? ` · échange de ${exchangedFrom(d, i.replacesItemId)}` : ""}{i.state.startsWith("cancelled") ? (i.state === "cancelled_returned" ? " · récupérée" : " · non récupérée") : ""}</span>
                  </div>
                  <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 2 }}>
                    <strong style={{ fontWeight: 600 }}>{formatFcfa(i.unitPriceFcfa)}</strong>
                    {i.discountFcfa > 0 && <span className="faint" style={{ fontSize: 12 }}>remise −{formatFcfa(i.discountFcfa)}</span>}
                    {canSeeCost && <span className="faint" style={{ fontSize: 12 }}>revient {formatFcfa(i.unitCostFcfa)}</span>}
                  </div>
                  {canProcess && status === "pending_payment" && i.state === "reserved" && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setConfirm({ kind: "release", itemId: i.id })} aria-label={`Libérer ${i.productName}, pointure ${formatSize(i.sizeX10)}`}>Libérer</button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <div className={`tots${canSeeCost ? " two" : ""}`}>
            <div className="card" style={{ padding: 16 }}>
              <dl className="tot">
                <div className="r"><dt className="muted">Sous-total</dt><dd>{formatFcfa(d.subtotalFcfa)}</dd></div>
                {d.discountFcfa > 0 && <div className="r"><dt className="muted">Remise</dt><dd>{formatFcfa(-d.discountFcfa)}</dd></div>}
                {d.exchangeCount > 0 && <div className="r"><dt className="muted">Dont écart d’échange</dt><dd>{d.exchangeDiffFcfa > 0 ? "+ " : ""}{formatFcfa(d.exchangeDiffFcfa)}</dd></div>}
                <div className="r"><dt><strong style={{ fontWeight: 600 }}>{status === "pending_payment" || status === "interrupted" ? "Total à payer" : "Total payé"}</strong></dt><dd className="disp" style={{ fontSize: 20 }}>{formatFcfa(d.totalFcfa)}</dd></div>
              </dl>
              <p className="hint" style={{ margin: "10px 0 0" }}>Montant officiel, identique à la page de suivi.</p>
            </div>
            {canSeeCost && (
              <div className="card" style={{ padding: 16 }}>
                <dl className="tot">
                  <div className="r"><dt className="muted">Prix de revient</dt><dd>{formatFcfa(cost)}</dd></div>
                  <div className="r"><dt className="muted">Marge</dt><dd>{marginPercent(d.totalFcfa, cost)} %</dd></div>
                  <div className="r"><dt><strong style={{ fontWeight: 600 }}>Bénéfice</strong></dt><dd className="disp" style={{ fontSize: 20 }}>{formatFcfa(d.totalFcfa - cost)}</dd></div>
                </dl>
                <p className="hint" style={{ margin: "10px 0 0" }}>Prix de vente − remise − prix de revient (achat + frais).</p>
              </div>
            )}
          </div>
        </div>

        <div className="col">
          <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 className="disp" style={{ margin: 0, fontSize: 15 }}>Client</h3>
            <strong style={{ fontWeight: 600 }}>{d.firstName} {d.lastName}</strong>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "var(--sunken)", borderRadius: 10, padding: "8px 8px 8px 12px" }}>
              <span style={{ fontSize: 14 }}>{d.phoneE164.replace(/^(\+229)(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, "$1 $2 $3 $4 $5 $6")}</span>
              {canProcess && status !== "cancelled" && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanel(panel === "phone" ? null : "phone")} aria-expanded={panel === "phone"}>Corriger</button>}
            </div>
            {panel === "phone" && <PhoneForm pending={pending} onCancel={() => setPanel(null)} onSubmit={(phone) => run(() => correctPhoneAction(d.id, phone), "Numéro corrigé.")} />}
            {whatsappLink(d.phoneE164) && (
              <a className="btn btn-secondary btn-sm" href={whatsappLink(d.phoneE164) ?? "#"} target="_blank" rel="noopener">Ouvrir la discussion WhatsApp</a>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(trackingUrl, "Lien de suivi copié.")}>Copier le lien de suivi</button>
            {d.contactVerifiedAt && <span className="hint">Contact vérifié par {d.contactVerifiedByName ?? "l’équipe"} le {formatDateTime(new Date(d.contactVerifiedAt))}.</span>}
          </section>

          {status === "arrived" && canProcess && (
            <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 className="disp" style={{ margin: 0, fontSize: 15 }}>Prévenir le client</h3>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(arrival, "Message copié.")}>Copier</button>
              </div>
              <pre className="msg">{arrival}</pre>
              {whatsappLink(d.phoneE164, arrival) && <a className="btn btn-secondary btn-sm" href={whatsappLink(d.phoneE164, arrival) ?? "#"} target="_blank" rel="noopener">Ouvrir WhatsApp avec ce message</a>}
            </section>
          )}

          {status === "pending_payment" && canProcess && (
            <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 className="disp" style={{ margin: 0, fontSize: 15 }}>Message de réponse</h3>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(reply, "Message copié.")}>Copier</button>
              </div>
              <pre className="msg">{reply}</pre>
            </section>
          )}

          <section className="card" style={{ padding: 16 }}>
            <h3 className="disp" style={{ margin: "0 0 12px", fontSize: 15 }}>Historique</h3>
            <ol className="hist">
              {[...d.events].reverse().map((e) => {
                const ev = describeEvent(e, customerName);
                return (
                  <li key={e.id}>
                    <span className="t">{formatTime(new Date(e.createdAt))}</span>
                    <span style={{ display: "flex", flexDirection: "column" }}>
                      <strong style={{ fontWeight: 600 }}>{ev.who}</strong>
                      <span className="muted">{ev.text}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}

function PhoneForm({ pending, onCancel, onSubmit }: { pending: boolean; onCancel: () => void; onSubmit: (phone: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form className="field" onSubmit={(e) => { e.preventDefault(); onSubmit(value); }}>
      <label className="lbl" htmlFor="phone-fix">Nouveau numéro (10 chiffres, 01…)</label>
      <input id="phone-fix" className="input" inputMode="tel" placeholder="01 00 00 00 00" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Retour</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={pending || value.trim() === ""}>Corriger</button>
      </div>
    </form>
  );
}

function CancelPanel({ d, pending, initialReason, onClose, onSubmit }: { d: OrderDetail; pending: boolean; initialReason: CancelReason; onClose: () => void; onSubmit: (v: { reason: CancelReason; note: string; refundFcfa: number; recoveredItemIds: string[] }) => void }) {
  const sold = d.items.filter((i) => i.state === "sold");
  const [reason, setReason] = useState<CancelReason>(initialReason);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(String(d.totalFcfa));
  const [recovered, setRecovered] = useState<string[]>(sold.map((i) => i.id));
  const refundNumber = /^\d+$/.test(refund.trim()) ? Number(refund.trim()) : NaN;
  const check = validateCancellation({ status: d.status, totalPaidFcfa: d.totalFcfa, refundFcfa: refundNumber, reason, note });
  const effect = Number.isNaN(refundNumber) ? null : refundLedger(refundNumber, sold.filter((i) => recovered.includes(i.id)).map((i) => i.unitCostFcfa));
  return (
    <form className="panel" aria-label="Annuler et rembourser" onSubmit={(e) => { e.preventDefault(); if (check.ok) onSubmit({ reason, note, refundFcfa: refundNumber, recoveredItemIds: recovered }); }}>
      <h3 className="disp" style={{ margin: 0, fontSize: 17 }}>Annuler et rembourser</h3>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="lbl">Motif</legend>
        {(Object.keys(CANCEL_REASON_LABELS) as CancelReason[]).map((r) => (
          <label key={r} className="radio"><input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />{CANCEL_REASON_LABELS[r]}</label>
        ))}
      </fieldset>
      {reason === "other" && (
        <div className="field">
          <label className="lbl" htmlFor="cancel-note">Précisez le motif</label>
          <input id="cancel-note" className="input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      <div className="field">
        <label className="lbl" htmlFor="refund">Montant remboursé (FCFA, de 0 à {formatFcfa(d.totalFcfa)})</label>
        <input id="refund" className="input" inputMode="numeric" value={refund} onChange={(e) => setRefund(e.target.value)} aria-invalid={!check.ok && refund !== ""} />
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="lbl">Paires récupérées (elles retournent en stock)</legend>
        {sold.map((i) => (
          <label key={i.id} className="radio">
            <input type="checkbox" checked={recovered.includes(i.id)} onChange={(e) => setRecovered((r) => (e.target.checked ? [...r, i.id] : r.filter((x) => x !== i.id)))} />
            {i.productName} · EU {formatSize(i.sizeX10)}
          </label>
        ))}
      </fieldset>
      {effect && (
        <p className="hint" style={{ margin: 0 }}>
          Effet sur les rapports, daté d’aujourd’hui : chiffre d’affaires {formatFcfa(effect.revenueDeltaFcfa)}, bénéfice {formatFcfa(effect.profitDeltaFcfa)}.
        </p>
      )}
      {!check.ok && refund !== "" && <p role="alert" style={{ margin: 0, color: "var(--danger)", fontSize: 13 }}>{check.message}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Retour</button>
        <button type="submit" className="btn btn-danger" disabled={pending || !check.ok}>{pending ? "…" : "Annuler la commande"}</button>
      </div>
    </form>
  );
}

/** « Pointure EU 42 de Nom » : la paire d'origine d'une ligne issue d'un échange. */
function exchangedFrom(d: OrderDetail, itemId: string): string {
  const from = d.items.find((x) => x.id === itemId);
  return from ? `${from.productName} EU ${formatSize(from.sizeX10)}` : "une autre paire";
}

function ExchangePanel({ d, options, pending, canCancel, onClose, onImpossible, onSubmit }: {
  d: OrderDetail;
  options: ExchangeProduct[];
  pending: boolean;
  canCancel: boolean;
  onClose: () => void;
  onImpossible: () => void;
  onSubmit: (input: { itemId: string; newProductSizeId: string }, diffFcfa: number) => void;
}) {
  // Une paire de précommande n'a pas de pointure en stock : elle ne s'échange pas ici (CdC §6.4).
  const returnable = d.items.filter((i) => i.state === "sold" && i.productSizeId !== null);
  const [itemId, setItemId] = useState(returnable[0]?.id ?? "");
  const item = returnable.find((i) => i.id === itemId);
  const [productId, setProductId] = useState(() => options.find((p) => p.id === returnable[0]?.productId)?.id ?? options[0]?.id ?? "");
  const [sizeId, setSizeId] = useState<string | null>(null);
  const product = options.find((p) => p.id === productId);
  const size = product?.sizes.find((z) => z.id === sizeId) ?? null;

  const sameSize = !!item && !!size && size.id === item.productSizeId;
  const paidBefore = item ? item.unitPriceFcfa - item.discountFcfa : 0;
  // La remise d'un code promo suit la paire échangée, s'il vise le nouveau modèle.
  const applied = item && d.promo?.itemId === item.id ? d.promo : null;
  const newDiscount = item && product ? carriedDiscount(applied, item.discountFcfa, product.priceFcfa, product.id) : 0;
  const promoLost = applied && product && !promoFollows(applied, product.id) ? applied.code : null;
  const diff = product && size ? product.priceFcfa - newDiscount - paidBefore : null;
  const text = diffText(sameSize ? null : diff);
  const invalid = !item || !product || !size || sameSize || size.available <= 0;

  function pickItem(next: string) {
    const it = returnable.find((i) => i.id === next);
    setItemId(next);
    setSizeId(null);
    if (it && options.some((p) => p.id === it.productId)) setProductId(it.productId);
  }

  if (returnable.length === 0) {
    return (
      <div className="panel" role="note">
        <h3 className="disp" style={{ margin: 0, fontSize: 17 }}>Échange</h3>
        <p className="muted" style={{ margin: 0 }}>Cette commande n’a aucune paire échangeable (les paires en précommande se règlent au cas par cas, puis s’enregistrent en annulation).</p>
        <div><button type="button" className="btn btn-ghost" onClick={onClose}>Retour</button></div>
      </div>
    );
  }

  return (
    <form
      className="panel"
      aria-label={`Échange sur ${d.reference}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid && item && size && diff !== null) onSubmit({ itemId: item.id, newProductSizeId: size.id }, diff);
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span className="ov">{d.reference} · accord pris sur WhatsApp</span>
        <h3 className="disp" style={{ margin: 0, fontSize: 17 }}>Échange</h3>
      </div>

      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <legend className="lbl">1 · Paire rendue</legend>
        {returnable.map((i) => (
          <button key={i.id} type="button" className={`choice${i.id === itemId ? " on" : ""}`} aria-pressed={i.id === itemId} onClick={() => pickItem(i.id)}>
            <span className="thumb" aria-hidden="true" style={{ width: 40, height: 40, ...(i.imageUrl ? { backgroundImage: `url(${i.imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" } : {}) }} />
            <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
              <strong style={{ fontWeight: 600, fontSize: 13 }}>{i.productName}</strong>
              <span className="faint" style={{ fontSize: 12 }}>EU {formatSize(i.sizeX10)}</span>
            </span>
            <strong style={{ fontWeight: 600, fontSize: 13 }}>{formatFcfa(i.unitPriceFcfa - i.discountFcfa)}</strong>
          </button>
        ))}
      </fieldset>

      <div className="field">
        <label className="lbl" htmlFor="ex-product">2 · Nouvelle paire : modèle</label>
        <select id="ex-product" className="input" value={productId} onChange={(e) => { setProductId(e.target.value); setSizeId(null); }}>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {p.brand} {p.name} · {formatFcfa(p.priceFcfa)}{item && p.id === item.productId ? " · même modèle" : ""}
            </option>
          ))}
        </select>
      </div>

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="lbl">Pointure · stock disponible</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {product?.sizes.map((z) => {
            const isReturned = !!item && z.id === item.productSizeId;
            return (
              <button
                key={z.id}
                type="button"
                className={`size${sizeId === z.id ? " on" : ""}${z.available > 0 && z.available <= 2 ? " low" : ""}`}
                aria-pressed={sizeId === z.id}
                disabled={z.available <= 0 || isReturned}
                aria-label={`EU ${z.label}, ${isReturned ? "paire rendue" : z.available <= 0 ? "rupture" : `${z.available} disponible${z.available > 1 ? "s" : ""}`}`}
                onClick={() => setSizeId(z.id)}
              >
                {z.label}
                <small>{isReturned ? "rendue" : z.available <= 0 ? "rupture" : `${z.available} dispo`}</small>
              </button>
            );
          })}
          {(!product || product.sizes.length === 0) && <span className="faint" style={{ fontSize: 13 }}>Aucune pointure proposée pour ce modèle.</span>}
        </div>
      </fieldset>

      <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 16, borderRadius: 16, background: "var(--sunken)", border: "1px solid var(--line)" }}>
        <span className="ov">Récapitulatif</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 10, alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", padding: "10px 12px", borderRadius: 12, background: "var(--surface)", border: "1px solid var(--line)", minWidth: 0 }}>
            <span className="faint" style={{ fontSize: 11 }}>Rendue</span>
            <strong style={{ fontWeight: 600, fontSize: 13 }}>{item?.productName}</strong>
            <span className="faint" style={{ fontSize: 12 }}>{item ? `EU ${formatSize(item.sizeX10)} · ${formatFcfa(paidBefore)}` : ""}</span>
          </div>
          <Icon name="arrow" />
          <div style={{ display: "flex", flexDirection: "column", padding: "10px 12px", borderRadius: 12, background: "var(--surface)", border: "1px solid var(--ink)", minWidth: 0 }}>
            <span className="faint" style={{ fontSize: 11 }}>Nouvelle</span>
            <strong style={{ fontWeight: 600, fontSize: 13 }}>{product?.name}</strong>
            <span className="faint" style={{ fontSize: 12 }}>{product && size ? `EU ${size.label} · ${formatFcfa(product.priceFcfa - newDiscount)}` : "Choisissez une pointure"}</span>
            {product && size && newDiscount > 0 && <span className="faint" style={{ fontSize: 12 }}>dont remise {applied?.code ?? ""} −{formatFcfa(newDiscount)}</span>}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, paddingTop: 4 }}>
          <strong style={{ fontWeight: 600 }}>{text.label}</strong>
          <span className="disp" style={{ fontSize: 22, lineHeight: "28px" }}>{diff === null || sameSize ? "—" : formatFcfa(Math.abs(diff))}</span>
        </div>
        <span className="faint" style={{ fontSize: 12 }}>{text.note}</span>
        {promoLost && <span role="note" style={{ fontSize: 13, fontWeight: 500, color: "var(--signal-ink)" }}>Le code {promoLost} ne vise pas ce modèle : aucune remise sur la nouvelle paire. Il est rendu au client pour un prochain achat.</span>}
        <div style={{ height: 1, background: "var(--line-2)" }} />
        <span className="lbl" style={{ margin: 0, fontSize: 12 }}>Mouvements de stock</span>
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><span className="badge st-payee" style={{ height: 20, fontSize: 11, padding: "0 8px" }}>+1</span>{item?.productName} · EU {item ? formatSize(item.sizeX10) : ""} → retour en stock</span>
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><span className="badge st-livreur" style={{ height: 20, fontSize: 11, padding: "0 8px" }}>−1</span>{size && product ? `${product.name} · EU ${size.label} → sortie du stock` : `${product?.name ?? "Modèle"} · pointure à choisir`}</span>
        {sameSize && <span role="alert" className="err-t">C’est la paire rendue : choisissez une autre pointure ou un autre modèle.</span>}
      </div>

      <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
        {canCancel ? <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onImpossible}>Échange impossible → annuler</button> : <span />}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Retour</button>
          <button type="submit" className="btn btn-primary" disabled={pending || invalid}>{pending ? "…" : "Enregistrer l’échange"}</button>
        </div>
      </div>
    </form>
  );
}

/** Vue Kanban (maquette Commande) : une colonne par étape ; un clic ouvre la commande dans la vue Liste. */
function Kanban({ orders, now, onOpen }: { orders: OrderListRow[]; now: Date; onOpen: (id: string) => void }) {
  return (
    <div className="kanban">
      {KANBAN_COLUMNS.map((col) => {
        const cards = orders.filter((o) => kanbanColumnOf(o, now) === col.id);
        return (
          <section key={col.id} className="kcol" aria-label={col.title}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "2px 4px 6px" }}>
              <span className={col.badge}><span className="dot" />{col.title}</span>
              <span className="faint" style={{ fontWeight: 600 }} aria-label={`${cards.length} commande${cards.length > 1 ? "s" : ""}`}>{cards.length}</span>
            </div>
            {cards.map((o) => {
              const timer = col.id === "pending" ? timerText(o.expiresAt, now) : null;
              return (
                <button key={o.id} type="button" className="kcard" onClick={() => onOpen(o.id)}>
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontWeight: 600 }}>{o.reference}</strong>
                    {timer && <span className={timer.cls}>{timer.text}</span>}
                  </span>
                  <span className="muted" style={{ fontSize: 13 }}>{o.customerName}</span>
                  <span className="faint" style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span>{o.pairs} {o.pairs > 1 ? "paires" : "paire"}</span>
                    <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{formatFcfa(o.totalFcfa)}</strong>
                  </span>
                  {col.id === "pending" && o.contactVerified && <span className="badge badge-verif" style={{ height: 20, fontSize: 11, alignSelf: "flex-start" }}>Contact vérifié</span>}
                  {o.isPreorder && col.id !== "preorder" && <span className="badge st-livreur" style={{ height: 20, fontSize: 11, alignSelf: "flex-start" }}>Précommande</span>}
                </button>
              );
            })}
            {cards.length === 0 && (
              <div className="faint" style={{ padding: "24px 8px", textAlign: "center", fontSize: 13, border: "1px dashed var(--line-2)", borderRadius: 12 }}>Aucune commande</div>
            )}
          </section>
        );
      })}
    </div>
  );
}
