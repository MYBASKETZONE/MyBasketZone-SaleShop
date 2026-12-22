import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { getPublicCampaign, type PublicCampaign } from "@/db/queries/preorders";
import { getShopInfo } from "@/db/queries/shop";
import { MAX_PAIRS_PER_ORDER } from "@/lib/rules/cart";
import { canReserve, countdownLabel } from "@/lib/rules/preorder";
import { formatCampaignDate, formatCampaignShort } from "@/lib/rules/time";

import { CampaignCollage } from "../../_components/campaign-collage";
import { Scrap, TornEdge } from "../../_components/torn";

import { CampaignOrder } from "./campaign-order";

export const metadata: Metadata = { title: "Précommande" };

type Params = Promise<{ slug: string }>;

function Skeleton() {
  return (
    <div aria-hidden="true">
      <div className="skel" style={{ height: 440, borderRadius: 0 }} />
      <div className="wrap" style={{ paddingTop: 40 }}>
        <div className="skel" style={{ height: 320 }} />
      </div>
    </div>
  );
}

/** Hero vert déchiré : nom de la campagne, photos des modèles et compte à rebours. */
function Hero({ campaign, now }: { campaign: PublicCampaign; now: Date }) {
  const starts = new Date(campaign.startsAt);
  const ends = new Date(campaign.endsAt);
  const count = campaign.models.length;
  const upcoming = campaign.phase === "upcoming";
  const open = canReserve(campaign.phase);
  const models = `${count} modèle${count > 1 ? "s" : ""} à prix spécial, quotas par pointure.`;
  const clock = open
    ? { value: countdownLabel(ends, now), title: "avant la fin de la campagne", short: "Fin de campagne", date: ends }
    : upcoming
      ? { value: countdownLabel(starts, now), title: "avant l’ouverture", short: "Ouverture", date: starts }
      : { value: "Terminée", title: "La campagne est close", short: "Campagne close", date: ends };

  return (
    <section className="on-dark camp-hero-band">
      <svg aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", mixBlendMode: "screen", opacity: 0.07 }}>
        <rect width="100%" height="100%" filter="url(#mbz-grain)" />
      </svg>
      <div className="wrap camp-hero">
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 14 }}>
          <Scrap tone="preOnGreen" rotate={-3} size={11} style={{ alignSelf: "flex-start" }}>Précommande</Scrap>
          <h1 className="f-disp camp-title">{campaign.name}</h1>
          <p className="camp-intro hide-m">
            {models} Réservez un ou plusieurs modèles dans la même commande ({MAX_PAIRS_PER_ORDER} paires max).
          </p>
          <p className="camp-intro hide-d">{models} Réservez un ou plusieurs modèles.</p>
          <div className="camp-clock hide-m">
            <span className="f-disp" style={{ fontSize: 28, color: "var(--accent)" }}>{clock.value}</span>
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ font: "700 15px var(--font-body)" }}>{clock.title}</span>
              <span style={{ fontSize: 14, color: "var(--text-on-primary-2)" }}>{formatCampaignDate(clock.date)}</span>
            </span>
          </div>
        </div>
        <div className="camp-collage hide-m">
          <CampaignCollage models={campaign.models} size="hero" />
        </div>
        <div className="camp-collage-small hide-d">
          <CampaignCollage models={campaign.models} size="heroSmall" />
        </div>
        <div className="camp-clock camp-clock-small hide-d">
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ font: "700 14px var(--font-body)" }}>{clock.short}</span>
            <span style={{ fontSize: 13, color: "var(--text-on-primary-2)" }}>{formatCampaignDate(clock.date)}</span>
          </span>
          <span className="f-disp" style={{ fontSize: 20, color: "var(--accent)" }}>{clock.value}</span>
        </div>
      </div>
      <TornEdge seed={67} amp={4.2} solid="top" placement="below" />
    </section>
  );
}

async function Campaign({ params }: { params: Params }) {
  const { slug } = await params;
  await connection(); // l'heure et les quotas restants changent à chaque requête : rien à prérendre
  const now = new Date();
  const [campaign, shop] = await Promise.all([getPublicCampaign(getDb(), slug, now), getShopInfo()]);
  if (!campaign) notFound();
  const open = canReserve(campaign.phase);
  const upcoming = campaign.phase === "upcoming";

  const steps = [
    { title: "Réservez vos paires", text: `Un ou plusieurs modèles, ${shop.reservationHours} h pour payer.` },
    { title: "Payez sur WhatsApp", text: "Seules les paires payées sont commandées." },
    { title: "Commande fournisseur", text: "Le nombre exact de paires payées, modèle par modèle." },
    { title: "Arrivage", text: "Vous êtes prévenu sur WhatsApp quand les paires arrivent." },
  ];

  return (
    <>
      <Hero campaign={campaign} now={now} />
      {!open && (
        <div className="wrap" style={{ paddingTop: 40 }}>
          <p role="status" style={{ padding: "14px 16px", borderRadius: 18, background: upcoming ? "var(--primary-soft)" : "var(--st-wait-bg)", color: upcoming ? "var(--primary)" : "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
            {upcoming ? (
              "Revenez à l’ouverture : les quantités sont limitées par pointure."
            ) : (
              <>Les réservations sont terminées. Retrouvez nos paires disponibles tout de suite dans le <Link href="/catalogue" className="ulink">catalogue</Link>.</>
            )}
          </p>
        </div>
      )}
      <CampaignOrder
        models={campaign.models}
        open={open}
        allowPromo={campaign.allowPromo}
        closedLabel={upcoming ? `Ouvre le ${formatCampaignShort(new Date(campaign.startsAt))}` : "Réservations terminées"}
      >
        <h2 className="f-disp camp-how-title">Comment ça marche</h2>
        <ol className="camp-how-list">
          {steps.map((s, i) => (
            <li key={s.title}>
              <span aria-hidden="true" className={`f-disp camp-num${i === steps.length - 1 ? " last" : ""}`}>{i + 1}</span>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingTop: 4 }}>
                <h3 style={{ font: "700 14.5px var(--font-body)" }}>{s.title}</h3>
                <p style={{ fontSize: 13.5, lineHeight: 1.45, color: "var(--text-2)" }}>{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </CampaignOrder>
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
