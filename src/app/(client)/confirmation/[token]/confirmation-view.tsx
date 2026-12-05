import Link from "next/link";

import type { TrackedOrder } from "@/db/queries/tracking";
import { displayStatus } from "@/lib/rules/order-status";
import { formatFcfa } from "@/lib/rules/money";
import { confirmationMessage, whatsappLink } from "@/lib/rules/whatsapp";

import { Countdown } from "../../_components/countdown";
import { CopyLink } from "../../_components/copy-link";
import { PairRow, PairsCard } from "../../_components/cart-lines";
import { IconWhatsApp } from "../../_components/icons";
import { groupPairs, orderPairKey, pairLines } from "@/lib/rules/cart";
import { formatDay } from "@/lib/rules/time";

import { Star } from "../../_components/logo";
import { Scrap, TornEdge } from "../../_components/torn";

/** Confirmation de commande, sans accès aux données. */
export function ConfirmationView({ order, token, shopWhatsappE164, now }: { order: TrackedOrder; token: string; shopWhatsappE164: string | null; now: Date }) {
  const status = displayStatus(order.status, order.expiresAt, now);
  const preorder = order.campaign
    ? { campaignName: order.campaign.name, endsLabel: formatDay(order.campaign.endsAt), pairs: pairLines(order.items) }
    : null;
  const message = confirmationMessage(order.reference, preorder);
  const wa = whatsappLink(shopWhatsappE164, message);
  const hours = Math.round((order.expiresAt.getTime() - order.reservedAt.getTime()) / 3_600_000);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
            <Star size={9} color="#000" />Commande réservée
          </span>
          <h1 className="f-disp" style={{ fontSize: "clamp(26px, 8.4vw, 52px)", lineHeight: 1, letterSpacing: "-.02em", whiteSpace: "nowrap" }}>{order.reference}</h1>
          <p style={{ color: "var(--text-2)" }}>
            {order.items.length} {order.items.length > 1 ? "paires" : "paire"} · {formatFcfa(order.totalFcfa)}
          </p>
        </div>
        <Scrap tone="reserved" rotate={3} size={11} variant={2}>Réservée {hours} h</Scrap>
      </div>

      {status === "pending_payment" && (
        <Countdown reservedAt={order.reservedAt.toISOString()} expiresAt={order.expiresAt.toISOString()} nowIso={now.toISOString()} />
      )}

      <section className="on-dark" style={{ position: "relative", background: "var(--primary)", color: "#fff", borderRadius: "28px 28px 0 0", padding: "24px 20px 30px", display: "flex", flexDirection: "column", gap: 14, marginBottom: 14 }}>
        <h2 className="f-disp" style={{ fontSize: 22 }}>Dernière étape : WhatsApp</h2>
        <p style={{ color: "var(--text-on-primary-2)", lineHeight: 1.5 }}>
          Envoyez ce message depuis le numéro saisi. L’équipe vous répond avec le montant et les moyens de paiement (8 h – 23 h, 7 j/7).
        </p>
        <p style={{ padding: "14px 18px", borderRadius: "20px 20px 20px 6px", background: "var(--primary-soft)", color: "var(--primary)", fontSize: 16, lineHeight: 1.4 }}>
          Bonjour, je confirme ma commande <b>{order.reference}</b>
        </p>
        {wa ? (
          <a href={wa} className="btn btn-wa" target="_blank" rel="noopener" style={{ background: "var(--primary-hover)", alignSelf: "stretch" }}>
            <IconWhatsApp size={20} />
            Ouvrir WhatsApp
          </a>
        ) : (
          <p role="status" style={{ padding: "12px 14px", borderRadius: 14, background: "var(--primary-hover)", fontSize: 14, lineHeight: 1.45 }}>
            Le numéro WhatsApp de la boutique n’est pas encore configuré. Copiez le message ci-dessus : « {message} ».
          </p>
        )}
        <TornEdge seed={83} amp={3.2} solid="top" placement="below" />
      </section>

      <section style={{ background: "var(--surface)", borderRadius: 24, padding: 20, display: "flex", flexDirection: "column", gap: 12, boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
        <h2 style={{ font: "700 16px var(--font-body)" }}>Votre lien de suivi</h2>
        <p style={{ color: "var(--text-2)", lineHeight: 1.45 }}>C’est votre seul accès à la commande : gardez-le ou ajoutez-le à vos favoris.</p>
        <CopyLink path={`/suivi/${token}`} label={`/suivi/${token.slice(0, 6)}…`} />
        <Link href={`/suivi/${token}`} className="btn btn-light" style={{ width: "100%" }}>Ouvrir ma page de suivi</Link>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ font: "700 16px var(--font-body)" }}>Récapitulatif</h2>
        <PairsCard>
          {groupPairs(order.items, orderPairKey).map(({ key, quantity, items: [item] }, i) => (
            <PairRow key={key} imageUrl={item.imageUrl} brand={item.brand} name={item.productName} sizeX10={item.sizeX10} priceFcfa={item.unitPriceFcfa} quantity={quantity} seed={50 + i * 9} />
          ))}
        </PairsCard>
      </section>
    </>
  );
}
