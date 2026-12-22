import Link from "next/link";

import { type CardBadge, type CatalogProduct, sizeRange, thumbnailUrl } from "@/lib/rules/catalog";
import { formatFcfa } from "@/lib/rules/money";

import { Scrap, type ScrapTone, TornEdge } from "./torn";

const BADGE_TONE: Record<CardBadge["kind"], ScrapTone> = {
  new: "new",
  low: "low",
  reserved: "reserved",
  soldout: "reserved",
  preorder: "pre",
};

/** Carte produit : feuille blanche arrondie en haut, déchirée en bas, photo sur fond tint. */
export function ProductCard({
  product,
  badge,
  index,
  animate = false,
  priority = false,
}: {
  product: Pick<CatalogProduct, "slug" | "name" | "brand" | "category" | "priceFcfa" | "imageUrl" | "sizes">;
  badge: CardBadge | null;
  /** Position dans la grille : fixe la graine de la déchirure et l'inclinaison. */
  index: number;
  animate?: boolean;
  priority?: boolean;
}) {
  const tilt = index % 2 === 0 ? -1.5 : 1.5;
  const range = sizeRange(product.sizes);
  return (
    <Link
      href={`/produit/${product.slug}`}
      className={`pcard${animate ? " card-in" : ""}`}
      style={{ ["--r" as string]: `${tilt}deg`, animationDelay: animate ? `${Math.min(index, 8) * 40}ms` : undefined }}
    >
      <div className="pcard-in">
        <div className="pcard-photo">
          {product.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnailUrl(product.imageUrl, 520)}
              alt={`${product.brand} ${product.name}`}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : undefined}
              width={346}
              height={300}
            />
          )}
        </div>
        {badge && (
          <span style={{ position: "absolute", left: 8, top: 10, zIndex: 4 }}>
            <Scrap tone={BADGE_TONE[badge.kind]} variant={index} rotate={index % 2 === 0 ? -4 : 3}>
              {badge.label}
            </Scrap>
          </span>
        )}
        <div className="pcard-body">
          <span className="f-lab" style={{ fontSize: 9, color: "var(--text-2)", letterSpacing: ".2em" }}>
            {product.brand} · {product.category}
          </span>
          <span className="pcard-name" style={{ font: "700 15px var(--font-body)", lineHeight: 1.2 }}>
            {product.name}
          </span>
          <span className="f-disp" style={{ fontSize: 14, marginTop: 2 }}>
            {formatFcfa(product.priceFcfa)}
          </span>
          {range && <span style={{ fontSize: 11.5, color: "var(--text-2)" }}>{range}</span>}
        </div>
        <TornEdge seed={31 + index * 7} amp={2.6} solid="top" placement="below" color="#FFFFFF" core={false} shadow={false} width={173} />
      </div>
    </Link>
  );
}
