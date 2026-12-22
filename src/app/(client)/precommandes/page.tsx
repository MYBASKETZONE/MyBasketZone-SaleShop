import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { listPublicCampaigns, type PublicCampaign } from "@/db/queries/preorders";
import { getShopInfo } from "@/db/queries/shop";
import { formatDay } from "@/lib/rules/time";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { IconChevron, IconWhatsApp } from "../_components/icons";
import { Star } from "../_components/logo";
import { PreorderBanner } from "../_components/preorder-banner";

export const metadata: Metadata = { title: "Précommandes" };

function Group({ title, campaigns }: { title: string; campaigns: PublicCampaign[] }) {
  if (campaigns.length === 0) return null;
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <h2 className="f-disp" style={{ fontSize: 20 }}>{title}</h2>
      {campaigns.map((c) => (
        <PreorderBanner key={c.id} campaign={c} />
      ))}
    </section>
  );
}

async function Campaigns() {
  await connection(); // phases et quotas calculés à l'instant de la requête
  const [all, shop] = await Promise.all([listPublicCampaigns(getDb(), new Date()), getShopInfo()]);
  const open = all.filter((c) => c.phase === "open");
  const upcoming = all.filter((c) => c.phase === "upcoming");
  const past = all.filter((c) => c.phase !== "open" && c.phase !== "upcoming").reverse();
  const wa = whatsappLink(shop.whatsappE164, "Bonjour, je voudrais être informé des prochaines précommandes");

  return (
    <>
      {open.length === 0 && upcoming.length === 0 && (
        <div style={{ background: "var(--surface)", borderRadius: 28, padding: "36px 20px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center", boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <h2 className="f-disp" style={{ fontSize: 22 }}>Aucune précommande en ce moment</h2>
          <p style={{ color: "var(--text-2)", maxWidth: 380, lineHeight: 1.5 }}>Les prochaines campagnes sont annoncées sur notre chaîne WhatsApp. En attendant, les paires disponibles tout de suite sont au catalogue.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
            <Link href="/catalogue" className="btn btn-ink">Voir le catalogue</Link>
            {wa && <a href={wa} className="btn btn-light" target="_blank" rel="noopener"><IconWhatsApp size={18} />WhatsApp</a>}
          </div>
        </div>
      )}
      <Group title="En cours" campaigns={open} />
      <Group title="À venir" campaigns={upcoming} />
      {past.length > 0 && (
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 className="f-disp" style={{ fontSize: 20 }}>Terminées</h2>
          <ul style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {past.map((c) => (
              <li key={c.id}>
                <Link href={`/precommande/${c.slug}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 64, padding: "12px 18px", borderRadius: 20, background: "var(--surface)" }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                    <span style={{ font: "700 15px var(--font-body)" }}>{c.name}</span>
                    <span style={{ fontSize: 13, color: "var(--text-2)" }}>Terminée le {formatDay(new Date(c.endsAt))}</span>
                  </span>
                  <IconChevron size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function PreordersPage() {
  return (
    <div className="wrap" style={{ paddingTop: 16, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 32 }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />
          Précommandes
        </span>
        <h1 className="f-disp page-title">Réservez avant l’arrivage</h1>
        <p style={{ color: "var(--text-2)", lineHeight: 1.5 }}>Un prix de précommande, des quantités limitées par pointure, une paire commandée après la fin de la campagne.</p>
      </header>
      <Suspense fallback={<div className="skel" style={{ height: 220 }} aria-hidden="true" />}>
        <Campaigns />
      </Suspense>
    </div>
  );
}
