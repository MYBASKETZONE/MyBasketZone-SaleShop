import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { listCampaigns } from "@/db/queries/preorders";
import { getShopInfo } from "@/db/queries/shop";
import { formatDateTime } from "@/lib/rules/time";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { IconChevron, IconWhatsApp } from "../_components/icons";
import { Star } from "../_components/logo";

export const metadata: Metadata = { title: "Précommandes" };

async function Campaigns() {
  await connection(); // phases et quotas calculés à l'instant de la requête
  const now = new Date();
  const [all, shop] = await Promise.all([listCampaigns(getDb(), now), getShopInfo()]);
  const shown = all.filter((c) => c.phase === "open" || c.phase === "upcoming").sort((a, b) => a.endsAt.localeCompare(b.endsAt));
  const wa = whatsappLink(shop.whatsappE164, "Bonjour, je voudrais être informé des prochaines précommandes");

  if (shown.length === 0) {
    return (
      <div style={{ background: "var(--surface)", borderRadius: 28, padding: "36px 20px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center", boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
        <h2 className="f-disp" style={{ fontSize: 22 }}>Aucune précommande en ce moment</h2>
        <p style={{ color: "var(--text-2)", maxWidth: 380, lineHeight: 1.5 }}>Les prochaines campagnes sont annoncées sur notre chaîne WhatsApp. En attendant, les paires disponibles tout de suite sont au catalogue.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <Link href="/catalogue" className="btn btn-ink">Voir le catalogue</Link>
          {wa && <a href={wa} className="btn btn-light" target="_blank" rel="noopener"><IconWhatsApp size={18} />WhatsApp</a>}
        </div>
      </div>
    );
  }
  return (
    <ul style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(min(360px, 100%), 1fr))" }}>
      {shown.map((c) => (
        <li key={c.id}>
          <Link href={`/precommande/${c.slug}`} style={{ display: "flex", flexDirection: "column", gap: 12, padding: "22px 20px", borderRadius: 28, background: "var(--surface)", boxShadow: "0 1px 2px rgba(0,0,0,.05)", minHeight: 160 }}>
            <span className="f-lab" style={{ fontSize: 9.5, letterSpacing: ".18em", color: "var(--text-2)" }}>
              {c.phase === "open" ? "En cours" : "À venir"}
            </span>
            <h2 className="f-disp" style={{ fontSize: 24, lineHeight: 1.1 }}>{c.name}</h2>
            <p style={{ color: "var(--text-2)", fontSize: 14, lineHeight: 1.5 }}>{c.modelNames.join(" · ")}</p>
            <p style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, font: "600 14px var(--font-body)" }}>
              <span>{c.phase === "open" ? `Jusqu’au ${formatDateTime(new Date(c.endsAt))}` : `Ouvre le ${formatDateTime(new Date(c.startsAt))}`}</span>
              <IconChevron size={18} />
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function PreordersPage() {
  return (
    <div className="wrap" style={{ paddingTop: 12, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 20, maxWidth: 880 }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />
          Précommandes
        </span>
        <h1 className="f-disp page-title">Réservez avant l’arrivage</h1>
        <p style={{ color: "var(--text-2)", lineHeight: 1.5 }}>Un prix de précommande, des quantités limitées par pointure, une paire commandée après la fin de la campagne.</p>
      </header>
      <Suspense fallback={<div className="skel" style={{ height: 180 }} aria-hidden="true" />}>
        <Campaigns />
      </Suspense>
    </div>
  );
}
