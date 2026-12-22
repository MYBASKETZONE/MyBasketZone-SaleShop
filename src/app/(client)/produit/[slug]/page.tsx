import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { getCatalog, getProductDetail, getReservedBySize } from "@/db/queries/catalog";
import { getPreorderProductIds } from "@/db/queries/preorders";
import { getShopInfo } from "@/db/queries/shop";
import { cardBadge, sizeViews, thumbnailUrl } from "@/lib/rules/catalog";
import { formatFcfa } from "@/lib/rules/money";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { IconChevronLeft, IconClock, IconTruck, IconWhatsApp } from "../../_components/icons";
import { ProductCard } from "../../_components/product-card";
import { Scrap, type ScrapTone } from "../../_components/torn";

import { BuyBox } from "./buy-box";
import { Gallery } from "./gallery";
import { ProductReviews } from "./product-reviews";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const detail = await getProductDetail((await params).slug);
  if (!detail) return { title: "Produit introuvable" };
  const { product } = detail;
  return {
    title: `${product.name} · ${product.brand}`,
    description: `${product.brand} ${product.name} à ${formatFcfa(product.priceFcfa)}. Réservez votre pointure, payez sur WhatsApp.`,
    openGraph: product.imageUrl ? { images: [thumbnailUrl(product.imageUrl, 1200)] } : undefined,
  };
}

const TONE = { new: "new", low: "low", reserved: "reserved", soldout: "reserved", preorder: "pre" } as const satisfies Record<string, ScrapTone>;

function Skeleton() {
  return (
    <div className="wrap" style={{ paddingTop: 24, display: "grid", gap: 20 }} aria-hidden="true">
      <div className="skel" style={{ height: 320 }} />
      <div className="skel" style={{ height: 40, width: "70%" }} />
      <div className="skel" style={{ height: 220 }} />
    </div>
  );
}

async function Detail({ params }: { params: Params }) {
  const { slug } = await params;
  const detail = await getProductDetail(slug);
  if (!detail) notFound();
  const [reserved, shop, catalog, preorders] = await Promise.all([getReservedBySize(), getShopInfo(), getCatalog(), getPreorderProductIds(getDb())]);
  const { product, images, siblings, lowStockThreshold, reservationHours } = detail;
  const now = new Date();
  const views = sizeViews(product, reserved, lowStockThreshold);
  const badge = cardBadge(product, reserved, lowStockThreshold, now);
  const photos = images.map((i) => ({ src: thumbnailUrl(i.url, 1200), thumb: thumbnailUrl(i.url, 240), label: i.label }));
  // Même catégorie d'abord, puis même marque, puis le reste : on complète toujours jusqu'à 4 fiches.
  const others = catalog.products.filter((p) => p.id !== product.id);
  const rank = (p: (typeof others)[number]) => (p.category === product.category ? 0 : p.brand === product.brand ? 1 : 2);
  const related = [...others].sort((a, b) => rank(a) - rank(b) || b.soldCount - a.soldCount).slice(0, 4);
  const wa = whatsappLink(shop.whatsappE164, `Bonjour, j’ai une question sur ${product.brand} ${product.name}`);
  const colorways = [{ id: product.id, slug: product.slug, name: product.name, imageUrl: product.imageUrl, priceFcfa: product.priceFcfa, current: true },
    ...siblings.map((s) => {
      const full = catalog.products.find((p) => p.id === s.id);
      return { id: s.id, slug: s.slug, name: s.name, imageUrl: s.imageUrl, priceFcfa: full?.priceFcfa ?? 0, current: false };
    })];

  return (
    <>
      <Link href="/catalogue" className="hide-d pdp-back">
        <IconChevronLeft size={18} />
        Catalogue
      </Link>
      <nav aria-label="Fil d’Ariane" className="hide-m wrap" style={{ font: "500 14px var(--font-body)", color: "var(--text-2)", padding: "22px 32px 18px" }}>
        <Link href="/" style={{ color: "var(--text-2)" }}>Accueil</Link> /{" "}
        <Link href="/catalogue" style={{ color: "var(--text-2)" }}>Catalogue</Link> / <span aria-current="page">{product.name}</span>
      </nav>

      <div className="wrap pdp">
        <Gallery
          photos={photos}
          alt={`${product.brand} ${product.name}`}
          badge={badge && <Scrap tone={TONE[badge.kind]} rotate={-3} size={11}>{badge.label}</Scrap>}
        />

        <div className="pdp-sheet">
          <span className="f-lab" style={{ fontSize: 10, color: "var(--text-2)", letterSpacing: ".2em" }}>
            {product.brand} · {product.category}
          </span>
          <h1 className="f-disp" style={{ fontSize: "clamp(30px, 4vw, 46px)", lineHeight: 1.05, marginTop: 8 }}>{product.name}</h1>
          <p className="f-disp" style={{ fontSize: "clamp(26px, 3vw, 34px)", marginTop: 18 }}>{formatFcfa(product.priceFcfa)}</p>

          {colorways.length > 1 && (
            <section style={{ marginTop: 26 }} aria-labelledby="colorways-title">
              <h2 id="colorways-title" style={{ font: "700 15px var(--font-body)" }}>Autres coloris</h2>
              <p style={{ fontSize: 13, color: "var(--text-2)", marginTop: 2 }}>Chaque coloris a sa propre fiche, son prix et son stock.</p>
              <ul className="colorways">
                {colorways.map((c) => (
                  <li key={c.id}>
                    <Link href={`/produit/${c.slug}`} aria-current={c.current ? "page" : undefined} className={`colorway${c.current ? " on" : ""}`}>
                      <span className="colorway-photo">
                        {c.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumbnailUrl(c.imageUrl, 240)} alt="" loading="lazy" />
                        )}
                      </span>
                      <span style={{ font: "600 12.5px var(--font-body)" }}>{c.name}</span>
                      <span className="f-disp" style={{ fontSize: 12.5 }}>{formatFcfa(c.priceFcfa)}</span>
                      {c.current && <span style={{ fontSize: 11, color: "var(--text-2)" }}>Cette fiche</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div style={{ marginTop: 28 }}>
            <BuyBox sizes={views} productName={product.name} whatsappHref={wa} />
          </div>

          <ul style={{ marginTop: 26, display: "flex", flexDirection: "column", gap: 14 }}>
            {[
              { icon: <IconClock size={18} />, text: `Paire réservée ${reservationHours} h dès la validation` },
              { icon: <IconWhatsApp size={18} />, text: "Paiement sur WhatsApp, au montant de votre suivi" },
              { icon: <IconTruck size={18} />, text: "Livraison à convenir avec l’équipe sur WhatsApp" },
            ].map((r) => (
              <li key={r.text} style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 15 }}>
                <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--primary-soft)", display: "grid", placeItems: "center", flex: "none" }}>{r.icon}</span>
                {r.text}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="wrap pdp-reviews">
        {product.description && (
          <section>
            <h2 className="f-disp" style={{ fontSize: 20 }}>Le modèle</h2>
            <p style={{ color: "var(--text-2)", marginTop: 10, lineHeight: 1.6, maxWidth: 640, whiteSpace: "pre-line" }}>{product.description}</p>
          </section>
        )}
        <Suspense fallback={null}>
          <ProductReviews productId={product.id} />
        </Suspense>
      </div>

      {related.length > 0 && (
        <section className="wrap" style={{ paddingTop: 44 }}>
          <h2 className="f-disp" style={{ fontSize: 24, marginBottom: 18 }}>À voir aussi</h2>
          <div className="home-grid related">
            {related.map((p, i) => (
              <ProductCard key={p.id} product={p} badge={cardBadge(p, reserved, lowStockThreshold, now, preorders.has(p.id))} index={i} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function ProductPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}
