import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { getPublicCampaign } from "@/db/queries/preorders";
import { getShopInfo } from "@/db/queries/shop";
import { thumbnailUrl } from "@/lib/rules/catalog";
import { formatFcfa } from "@/lib/rules/money";
import { canReserve } from "@/lib/rules/preorder";
import { formatDateTime } from "@/lib/rules/time";

import { IconChevronLeft, IconClock, IconTruck, IconWhatsApp } from "../../_components/icons";
import { Star } from "../../_components/logo";
import { TornPhoto } from "../../_components/torn";

import { PreorderBuy } from "./preorder-buy";

export const metadata: Metadata = { title: "Précommande" };

type Params = Promise<{ slug: string }>;

function Skeleton() {
  return (
    <div className="wrap" style={{ paddingTop: 24, display: "grid", gap: 20 }} aria-hidden="true">
      <div className="skel" style={{ height: 40, width: "70%" }} />
      <div className="skel" style={{ height: 120 }} />
      <div className="skel" style={{ height: 320 }} />
    </div>
  );
}

/** « dans 3 j 4 h », « dans 5 h » : durée restante avant la fin, arrondie à l'heure. */
function untilText(end: Date, now: Date): string {
  const hours = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 3_600_000));
  const d = Math.floor(hours / 24);
  const h = hours % 24;
  return d > 0 ? `${d} j ${h} h` : `${h} h`;
}

async function Campaign({ params }: { params: Params }) {
  const { slug } = await params;
  await connection(); // l'heure et les quotas restants changent à chaque requête : rien à prérendre
  const now = new Date();
  const [campaign, shop] = await Promise.all([getPublicCampaign(getDb(), slug, now), getShopInfo()]);
  if (!campaign) notFound();
  const open = canReserve(campaign.phase);
  const ends = new Date(campaign.endsAt);
  const starts = new Date(campaign.startsAt);
  const over = campaign.phase === "grace" || campaign.phase === "ended" || campaign.phase === "closed";

  return (
    <>
      <div className="wrap" style={{ paddingTop: 10, display: "flex", flexDirection: "column", gap: 20, maxWidth: 880 }}>
        <Link href="/catalogue" className="hide-d" style={{ display: "flex", alignItems: "center", gap: 4, minHeight: 44, font: "600 14.5px var(--font-body)", margin: "0 -4px" }}>
          <IconChevronLeft size={18} />
          Catalogue
        </Link>
        <header style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
            <Star size={9} color="#000" />
            Précommande
          </span>
          <h1 className="f-disp page-title">{campaign.name}</h1>
          <p style={{ color: "var(--text-2)", lineHeight: 1.5 }}>
            {open
              ? `Réservations jusqu’au ${formatDateTime(ends)} · il reste ${untilText(ends, now)}.`
              : campaign.phase === "upcoming"
                ? `Les réservations ouvrent le ${formatDateTime(starts)}.`
                : `Cette campagne s’est terminée le ${formatDateTime(ends)}.`}
          </p>
        </header>

        {over && (
          <p role="status" style={{ padding: "14px 16px", borderRadius: 18, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
            Les réservations sont terminées. Retrouvez nos paires disponibles tout de suite dans le <Link href="/catalogue" className="ulink">catalogue</Link>.
          </p>
        )}
        {campaign.phase === "upcoming" && (
          <p role="status" style={{ padding: "14px 16px", borderRadius: 18, background: "var(--primary-soft)", color: "var(--primary)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
            Revenez à l’ouverture : les quantités sont limitées par pointure.
          </p>
        )}

        <ul style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {[
            { icon: <IconClock size={18} />, text: `Réservation de ${shop.reservationHours} h dès la validation, paiement sur WhatsApp` },
            { icon: <IconTruck size={18} />, text: "Les paires sont commandées après la fin de la campagne, puis livrées : délai à convenir avec l’équipe" },
            { icon: <IconWhatsApp size={18} />, text: "Un éventuel échange à l’arrivage se règle avec l’équipe sur WhatsApp" },
          ].map((r) => (
            <li key={r.text} style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 15 }}>
              <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--primary-soft)", display: "grid", placeItems: "center", flex: "none" }}>{r.icon}</span>
              {r.text}
            </li>
          ))}
        </ul>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {campaign.models.map((m, i) => (
            <section key={m.productId} aria-label={`${m.brand} ${m.name}`} style={{ background: "var(--surface)", borderRadius: 28, padding: "22px 18px 24px", boxShadow: "0 1px 2px rgba(0,0,0,.05)", display: "grid", gap: 20 }} className="pre-model">
              <div style={{ display: "grid", placeItems: "center", padding: 8 }}>
                <TornPhoto src={m.imageUrl && thumbnailUrl(m.imageUrl, 900)} alt={`${m.brand} ${m.name}`} width={320} height={240} seed={30 + i * 11} rotate={i % 2 === 0 ? -2 : 2} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
                <div>
                  <span className="f-lab" style={{ fontSize: 10, color: "var(--text-2)", letterSpacing: ".2em" }}>{m.brand}</span>
                  <h2 className="f-disp" style={{ fontSize: 26, lineHeight: 1.1, marginTop: 6 }}>{m.name}</h2>
                  <p style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
                    <span className="f-disp" style={{ fontSize: 28 }}>{formatFcfa(m.priceFcfa)}</span>
                    {m.regularPriceFcfa > m.priceFcfa && <s style={{ color: "var(--text-2)" }}>{formatFcfa(m.regularPriceFcfa)}</s>}
                    <span className="f-lab" style={{ fontSize: 9, letterSpacing: ".16em", padding: "3px 9px", borderRadius: 999, background: "var(--primary-tint)" }}>Prix de précommande</span>
                  </p>
                </div>
                <PreorderBuy sizes={m.sizes.map((s) => ({ quotaId: s.quotaId, sizeX10: s.sizeX10, remaining: s.remaining }))} productName={`${m.brand} ${m.name}`} open={open} />
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

export default function CampaignPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Campaign params={params} />
    </Suspense>
  );
}
