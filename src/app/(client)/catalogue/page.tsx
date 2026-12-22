import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { getCatalog, getReservedBySize } from "@/db/queries/catalog";
import { getPreorderProductIds } from "@/db/queries/preorders";
import {
  cardBadge,
  type CatalogQuery,
  catalogSearchParams,
  facet,
  filterCatalog,
  offeredSizes,
  pairsLabel,
  parseCatalogQuery,
} from "@/lib/rules/catalog";
import { formatSize } from "@/lib/rules/sizes";
import { formatFcfa } from "@/lib/rules/money";

import { IconSearch } from "../_components/icons";
import { Star } from "../_components/logo";
import { ProductCard } from "../_components/product-card";

import { FiltersForm, MobileFilters, SortSelect } from "./catalogue-filters";

export const metadata: Metadata = {
  title: "Catalogue",
  description: "Toutes les paires de la boutique : pointures EU, prix en FCFA, stock exact.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const href = (q: Partial<CatalogQuery>) => {
  const qs = catalogSearchParams(q).toString();
  return qs ? `/catalogue?${qs}` : "/catalogue";
};

/** Pastilles des réglages actifs, chacune renvoie vers la même liste sans ce réglage. */
function activeFilters(q: CatalogQuery): { label: string; to: string }[] {
  const out: { label: string; to: string }[] = [];
  for (const c of q.categories) out.push({ label: c, to: href({ ...q, categories: q.categories.filter((x) => x !== c) }) });
  for (const b of q.brands) out.push({ label: b, to: href({ ...q, brands: q.brands.filter((x) => x !== b) }) });
  for (const s of q.sizes) out.push({ label: `Pointure ${formatSize(s)}`, to: href({ ...q, sizes: q.sizes.filter((x) => x !== s) }) });
  if (q.minPrice != null) out.push({ label: `Dès ${formatFcfa(q.minPrice)}`, to: href({ ...q, minPrice: null }) });
  if (q.maxPrice != null) out.push({ label: `Jusqu’à ${formatFcfa(q.maxPrice)}`, to: href({ ...q, maxPrice: null }) });
  if (q.availableOnly) out.push({ label: "Disponible maintenant", to: href({ ...q, availableOnly: false }) });
  if (q.q) out.push({ label: `« ${q.q} »`, to: href({ ...q, q: "" }) });
  return out;
}

function Skeleton() {
  return (
    <div className="grid-cards" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="skel" style={{ height: 290 }} />
      ))}
    </div>
  );
}

async function Results({ searchParams }: { searchParams: SearchParams }) {
  const query = parseCatalogQuery(await searchParams);
  const [catalog, reserved, preorders] = await Promise.all([getCatalog(), getReservedBySize(), getPreorderProductIds(getDb())]);
  const now = new Date();
  const items = filterCatalog(catalog.products, query, reserved);
  const categories = facet(catalog.products, (p) => p.category);
  const brands = facet(catalog.products, (p) => p.brand);
  const sizes = offeredSizes(catalog.products);
  const chips = activeFilters(query);
  const clean = chips.length === 0 && query.sort === "popularite";
  const filtersProps = { query, categories, brands, sizes, resultCount: items.length };

  // Mobile : une seule catégorie à la fois, en pastilles.
  const chipFor = (c: string | null) => (c === null ? query.categories.length === 0 : query.categories.length === 1 && query.categories[0] === c);
  const hiddenFilters = chips.filter((c) => !categories.some((x) => x.value === c.label)).length;

  const grid = (
    <>
      {items.length === 0 ? (
        <div style={{ padding: "48px 8px", textAlign: "center", display: "flex", flexDirection: "column", gap: 14, alignItems: "center" }}>
          <p className="f-disp" style={{ fontSize: 20 }}>Aucune paire ne correspond</p>
          <p style={{ color: "var(--text-2)", maxWidth: 360 }}>Essayez une autre pointure ou retirez un filtre pour voir plus de paires.</p>
          <Link href="/catalogue" className="btn btn-ink">Tout effacer</Link>
        </div>
      ) : (
        <div className="grid-cards">
          {items.map((p, i) => (
            <ProductCard key={p.id} product={p} badge={cardBadge(p, reserved, catalog.lowStockThreshold, now, preorders.has(p.id))} index={i} animate={clean && i < 8} priority={i < 2} />
          ))}
        </div>
      )}
    </>
  );

  return (
    <>
      {/* En-tête de page */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
            <Star size={9} color="#000" />Catalogue
          </span>
          <h1 className="f-disp" style={{ fontSize: "clamp(28px, 4.2vw, 52px)", lineHeight: 1 }}>Toutes les paires</h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span aria-live="polite" style={{ font: "600 13px var(--font-body)", color: "var(--text-2)", whiteSpace: "nowrap" }}>{pairsLabel(items.length)}</span>
          <span className="hide-m"><SortSelect value={query.sort} idPrefix="d" style={{ height: 44, fontSize: 14.5, padding: "0 18px" }} /></span>
        </div>
      </div>

      {/* Mobile : recherche, catégories, filtres et tri */}
      <div className="hide-d" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <form action="/catalogue" role="search" style={{ position: "relative" }}>
          <label htmlFor="m-q" className="sr">Rechercher</label>
          <span style={{ position: "absolute", left: 16, top: 16, color: "var(--text-2)" }}><IconSearch size={20} /></span>
          <input id="m-q" name="q" className="input2" type="search" placeholder="Air Force, Samba, 550…" defaultValue={query.q} style={{ paddingLeft: 46 }} />
          {query.categories.map((c) => <input key={c} type="hidden" name="categorie" value={c} />)}
          {query.sort !== "popularite" && <input type="hidden" name="tri" value={query.sort} />}
        </form>
        <div className="noscroll" role="group" aria-label="Catégories" style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px", padding: "0 16px" }}>
          <Link href={href({ ...query, categories: [] })} className={`chip${chipFor(null) ? " chip-on" : ""}`} aria-current={chipFor(null) ? "true" : undefined}>Tout</Link>
          {categories.map((c) => (
            <Link key={c.value} href={href({ ...query, categories: [c.value] })} className={`chip${chipFor(c.value) ? " chip-on" : ""}`} aria-current={chipFor(c.value) ? "true" : undefined}>
              {c.value}
            </Link>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <MobileFilters activeCount={hiddenFilters}>
            <FiltersForm {...filtersProps} autoSubmit={false} idPrefix="m" />
          </MobileFilters>
          <SortSelect value={query.sort} idPrefix="m" style={{ flex: 1, minWidth: 0 }} />
        </div>
        {chips.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {chips.map((c) => (
              <Link key={c.label} href={c.to} className="chip chip-on" aria-label={`Retirer le filtre ${c.label}`}>{c.label} ×</Link>
            ))}
          </div>
        )}
        {grid}
      </div>

      {/* Desktop : filtres latéraux + grille */}
      <div className="hide-m" style={{ display: "flex", gap: 32, alignItems: "flex-start" }}>
        <aside aria-label="Filtres" style={{ width: 260, flex: "none", background: "var(--surface)", borderRadius: 28, padding: "24px 24px 20px", boxShadow: "0 1px 2px rgba(0,0,0,.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <h2 className="f-disp" style={{ fontSize: 20 }}>Filtres</h2>
            <Link href="/catalogue" className="ulink">Réinitialiser</Link>
          </div>
          <FiltersForm {...filtersProps} autoSubmit idPrefix="d" />
        </aside>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          {chips.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              {chips.map((c) => (
                <Link key={c.label} href={c.to} className="chip chip-on" aria-label={`Retirer le filtre ${c.label}`}>{c.label} ×</Link>
              ))}
              <Link href="/catalogue" className="ulink">Tout effacer</Link>
            </div>
          )}
          {grid}
        </div>
      </div>
    </>
  );
}

export default function CataloguePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="wrap" style={{ paddingTop: 6, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 16 }}>
      <nav aria-label="Fil d’Ariane" className="hide-m" style={{ font: "500 14px var(--font-body)", color: "var(--text-2)", padding: "22px 0 4px" }}>
        <Link href="/" style={{ color: "var(--text-2)" }}>Accueil</Link> / <span aria-current="page">Catalogue</span>
      </nav>
      <Suspense fallback={<Skeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
