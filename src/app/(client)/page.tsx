import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { getDb } from "@/db/client";

import { getCatalog, getReservedBySize } from "@/db/queries/catalog";
import { listPublicCampaigns } from "@/db/queries/preorders";
import { getShopInfo } from "@/db/queries/shop";
import { cardBadge, facet, filterCatalog, parseCatalogQuery, thumbnailUrl } from "@/lib/rules/catalog";

import { IconBox, IconChevron, IconClock, IconTruck, IconWhatsApp } from "./_components/icons";
import { Star } from "./_components/logo";
import { PreorderBanner } from "./_components/preorder-banner";
import { ProductCard } from "./_components/product-card";
import { TornEdge, TornPhoto, TornStrip } from "./_components/torn";

const STEPS = [
  { title: "Choisissez votre pointure", text: "Le stock affiché est exact, pointure par pointure." },
  { title: "Réservez en 30 secondes", text: "Prénom, nom et numéro WhatsApp. Pas de compte." },
  { title: "Confirmez sur WhatsApp", text: "Le message contient votre référence ; le montant qui fait foi est sur votre suivi." },
];

function SectionLabel({ children }: { children: string }) {
  return (
    <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
      <Star size={9} color="#000" />
      {children}
    </span>
  );
}

async function Home() {
  await connection(); // campagnes et quotas calculés à l'instant de la requête
  const now = new Date();
  const [catalog, reserved, shop, campaigns] = await Promise.all([getCatalog(), getReservedBySize(), getShopInfo(), listPublicCampaigns(getDb(), now)]);
  const open = campaigns.filter((c) => c.phase === "open");
  const campaign = open[0]; // la fin la plus proche
  const preorders = new Set(open.flatMap((c) => c.models.map((m) => m.productId)));
  const newest = filterCatalog(catalog.products, parseCatalogQuery({ tri: "nouveautes" }), reserved);
  const wall = newest.slice(0, 5);
  const categories = facet(catalog.products, (p) => p.category);
  const withPhoto = newest.filter((p) => p.imageUrl);
  const [a, b, c] = withPhoto;
  const ticker = newest.slice(0, 4).map((p) => p.name);

  return (
    <>
      {/* Héros */}
      <section className="on-dark" style={{ position: "relative", background: "var(--primary)", color: "var(--text-on-primary)" }}>
        <svg aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", mixBlendMode: "screen", opacity: 0.07 }}>
          <rect width="100%" height="100%" filter="url(#mbz-grain)" />
        </svg>
        <div className="wrap hero">
          <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 14 }}>
            <span className="f-lab" style={{ fontSize: 9.5, color: "var(--text-on-primary-2)" }}>Sneakers · Cotonou</span>
            <h1 className="f-disp hero-title">
              Réservez votre paire.
              <br />
              <span style={{ color: "var(--text-on-primary-2)" }}>Payez sur WhatsApp.</span>
            </h1>
            <p style={{ fontSize: 15, lineHeight: 1.5, color: "var(--text-on-primary-2)", maxWidth: 420 }}>
              Stock exact pointure par pointure. Votre paire est bloquée {catalog.reservationHours} h dès la commande, sans compte à créer.
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
              <Link href="/catalogue" className="btn btn-acid">
                Voir le catalogue
                <IconChevron size={18} />
              </Link>
              <Link href="/precommandes" className="btn" style={{ color: "#FFFFFF", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.72)" }}>
                <span className="hide-d">Précos</span>
                <span className="hide-m">Précommandes en cours</span>
              </Link>
            </div>
          </div>
          {a && (
            <div className="hero-stage" aria-hidden={false}>
              <span className="hide-m">
                <span style={{ position: "absolute", right: 0, top: 0 }}>
                  <TornPhoto src={a.imageUrl && thumbnailUrl(a.imageUrl, 800)} alt={`${a.brand} ${a.name}`} width={380} height={270} seed={5} rotate={4} priority />
                </span>
                {b && (
                  <span style={{ position: "absolute", left: 0, top: 150, zIndex: 2 }}>
                    <TornPhoto src={b.imageUrl && thumbnailUrl(b.imageUrl, 600)} alt={`${b.brand} ${b.name}`} width={260} height={180} seed={9} rotate={-6} />
                  </span>
                )}
                {c && (
                  <span style={{ position: "absolute", right: 30, top: 300, zIndex: 3 }}>
                    <TornPhoto src={c.imageUrl && thumbnailUrl(c.imageUrl, 500)} alt={`${c.brand} ${c.name}`} width={220} height={150} seed={14} rotate={5} />
                  </span>
                )}
              </span>
              <span className="hide-d">
                {b && (
                  <span style={{ position: "absolute", left: 4, top: 40, zIndex: 1 }}>
                    <TornPhoto src={b.imageUrl && thumbnailUrl(b.imageUrl, 400)} alt={`${b.brand} ${b.name}`} width={156} height={108} seed={9} rotate={-7} />
                  </span>
                )}
                <span style={{ position: "absolute", right: -6, top: 0, zIndex: 2 }}>
                  <TornPhoto src={a.imageUrl && thumbnailUrl(a.imageUrl, 520)} alt={`${a.brand} ${a.name}`} width={232} height={160} seed={5} rotate={4} priority />
                </span>
              </span>
            </div>
          )}
        </div>
        {ticker.length > 0 && (
          <>
            <div className="hero-ticker hide-d">
              <TornStrip width={438} height={46} seed={21} color="#FFFFFF" coreColor="var(--primary-soft)" contentStyle={{ justifyContent: "flex-start", gap: 14, paddingLeft: 30, whiteSpace: "nowrap", overflow: "hidden", color: "#000", fontSize: 12.5 }}>
                <span className="f-disp">Nouvel arrivage</span>
                {ticker.slice(0, 3).map((t) => (
                  <span key={t} className="f-disp" style={{ display: "contents" }}>
                    <Star size={10} color="#000" />
                    <span>{t}</span>
                  </span>
                ))}
              </TornStrip>
            </div>
            <div className="hero-ticker hero-ticker-d hide-m">
              <TornStrip width={1520} height={56} seed={23} color="#FFFFFF" coreColor="var(--primary-soft)" contentStyle={{ gap: 22, whiteSpace: "nowrap", overflow: "hidden", color: "#000", fontSize: 15 }}>
                <span className="f-disp">Nouvel arrivage</span>
                {[...ticker, `Réservation ${catalog.reservationHours} h`, "Paiement WhatsApp"].map((t) => (
                  <span key={t} className="f-disp" style={{ display: "contents" }}>
                    <Star size={12} color="#000" />
                    <span>{t}</span>
                  </span>
                ))}
                <Star size={12} color="#000" />
              </TornStrip>
            </div>
          </>
        )}
        <TornEdge seed={3} amp={4.2} solid="top" placement="below" />
      </section>

      {/* Catégories */}
      {categories.length > 0 && (
        <div className="wrap noscroll" style={{ display: "flex", gap: 8, overflowX: "auto", paddingTop: 44 }}>
          <Link href="/catalogue" className="chip chip-on">Tout</Link>
          {categories.map((cat) => (
            <Link key={cat.value} href={`/catalogue?categorie=${encodeURIComponent(cat.value)}`} className="chip">{cat.value}</Link>
          ))}
          {campaign && <Link href="/precommandes" className="chip hide-m">Précommandes</Link>}
        </div>
      )}

      {/* Campagne de précommande en cours */}
      {campaign && (
        <div className="wrap" style={{ paddingTop: 44 }}>
          <PreorderBanner campaign={campaign} />
        </div>
      )}

      {/* Le mur des arrivages */}
      {wall.length > 0 && (
        <section className="wrap" style={{ paddingTop: 40, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <SectionLabel>Nouveautés</SectionLabel>
              <h2 className="f-disp" style={{ fontSize: "clamp(22px, 2.6vw, 30px)", lineHeight: 1.1 }}>Le mur des arrivages</h2>
            </div>
            <Link href="/catalogue?tri=nouveautes" style={{ display: "flex", alignItems: "center", gap: 2, whiteSpace: "nowrap", minHeight: 44, font: "600 13.5px var(--font-body)" }}>
              Tout voir
              <IconChevron size={16} />
            </Link>
          </div>
          <div className="home-grid">
            {wall.map((p, i) => (
              <ProductCard key={p.id} product={p} badge={cardBadge(p, reserved, catalog.lowStockThreshold, now, preorders.has(p.id))} index={i} animate priority={i < 2} />
            ))}
          </div>
        </section>
      )}

      {/* Bande de réassurance */}
      <div className="on-dark reassure-band hide-d">
        <TornStrip width={418} height={66} seed={41} amp={3.4} contentStyle={{ gap: 16, color: "#FFFFFF", font: "600 12.5px var(--font-body)" }}>
          <span className="reassure-item"><IconBox size={17} />Stock exact</span>
          <span className="reassure-item"><IconClock size={17} />Réservée {shop.reservationHours} h</span>
          <span className="reassure-item"><IconWhatsApp size={17} stroke="#25D366" />Paiement WhatsApp</span>
        </TornStrip>
      </div>
      <div className="on-dark reassure-band reassure-band-d hide-m">
        <TornStrip width={1500} height={76} seed={43} amp={3.6} contentStyle={{ gap: 56, flexWrap: "wrap", color: "#FFFFFF", font: "600 15px var(--font-body)" }}>
          <span className="reassure-item"><IconBox size={20} />Stock exact par pointure</span>
          <span className="reassure-item"><IconClock size={20} />Paire réservée {shop.reservationHours} h</span>
          <span className="reassure-item"><IconWhatsApp size={20} stroke="#25D366" />Paiement sur WhatsApp</span>
          <span className="reassure-item"><IconTruck size={20} />Livraison à convenir sur WhatsApp</span>
        </TornStrip>
      </div>

      {/* Comment ça marche : feuille blanche déchirée en haut */}
      <section style={{ position: "relative", zIndex: 1, background: "var(--surface)", marginTop: 10, paddingTop: 48, paddingBottom: 56 }}>
        <TornEdge seed={57} amp={3.4} solid="bottom" placement="above" color="#FFFFFF" core={false} />
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <SectionLabel>Comment ça marche</SectionLabel>
            <h2 className="f-disp" style={{ fontSize: "clamp(22px, 2.6vw, 30px)", lineHeight: 1.1 }}>Trois étapes, zéro compte</h2>
          </div>
          <ol className="steps" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {STEPS.map((s, i) => (
              <li key={s.title} className="step">
                <span
                  className="f-disp"
                  aria-hidden="true"
                  style={{
                    width: 44,
                    height: 44,
                    flex: "none",
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 17,
                    background: i === 2 ? "var(--primary-soft)" : "var(--primary)",
                    color: i === 2 ? "var(--primary)" : "var(--text-on-primary)",
                  }}
                >
                  {i + 1}
                </span>
                <div>
                  <h3 style={{ font: "700 15px var(--font-body)" }}>
                    <span className="sr">Étape {i + 1} : </span>
                    {s.title}
                  </h3>
                  <p style={{ color: "var(--text-2)", fontSize: 14.5, lineHeight: 1.5, marginTop: 4 }}>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 560, borderRadius: 0 }} aria-hidden="true" />}>
      <Home />
    </Suspense>
  );
}
