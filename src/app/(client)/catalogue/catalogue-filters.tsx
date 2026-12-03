"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";

import { IconFilters } from "../_components/icons";

import { type CatalogQuery, type Facet, SORT_LABELS, SORTS, type CatalogSort } from "@/lib/rules/catalog";
import { formatSize } from "@/lib/rules/sizes";

type FormProps = {
  query: CatalogQuery;
  categories: Facet[];
  brands: Facet[];
  sizes: number[];
  /** Desktop : la liste se met à jour à chaque changement. Mobile : bouton « Afficher ». */
  autoSubmit: boolean;
  idPrefix: string;
  resultCount: number;
};

/** Formulaire GET des filtres : l'adresse porte tous les réglages (partageable, sans JavaScript côté serveur). */
export function FiltersForm({ query, categories, brands, sizes, autoSubmit, idPrefix, resultCount }: FormProps) {
  const ref = useRef<HTMLFormElement>(null);
  const submitIfAuto = () => {
    if (autoSubmit) ref.current?.requestSubmit();
  };
  const id = (s: string) => `${idPrefix}-${s}`;
  return (
    <form ref={ref} action="/catalogue" method="get" onChange={submitIfAuto}>
      {query.q && <input type="hidden" name="q" value={query.q} />}
      {query.sort !== "popularite" && <input type="hidden" name="tri" value={query.sort} />}

      <fieldset className="fgroup" style={{ border: 0, margin: 0, minWidth: 0 }}>
        <legend className="flabel" style={{ padding: 0 }}>Catégorie</legend>
        {categories.map((c) => (
          <label key={c.value} className="fchk">
            <input type="checkbox" name="categorie" value={c.value} defaultChecked={query.categories.includes(c.value)} />
            {c.value}
            <span className="n">{c.count}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="fgroup" style={{ border: 0, margin: 0, minWidth: 0 }}>
        <legend className="flabel" style={{ padding: 0 }}>Marque</legend>
        {brands.map((b) => (
          <label key={b.value} className="fchk">
            <input type="checkbox" name="marque" value={b.value} defaultChecked={query.brands.includes(b.value)} />
            {b.value}
            <span className="n">{b.count}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="fgroup" style={{ border: 0, margin: 0, minWidth: 0 }}>
        <legend className="flabel" style={{ padding: 0 }}>Prix (FCFA)</legend>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label htmlFor={id("min")} className="sr">Prix minimum</label>
          <input id={id("min")} name="min" className="input2" inputMode="numeric" placeholder="Min" defaultValue={query.minPrice ?? ""} style={{ height: 44 }} onBlur={submitIfAuto} />
          <span aria-hidden="true">–</span>
          <label htmlFor={id("max")} className="sr">Prix maximum</label>
          <input id={id("max")} name="max" className="input2" inputMode="numeric" placeholder="Max" defaultValue={query.maxPrice ?? ""} style={{ height: 44 }} onBlur={submitIfAuto} />
        </div>
      </fieldset>

      {sizes.length > 0 && (
        <fieldset className="fgroup" style={{ border: 0, margin: 0, minWidth: 0 }}>
          <legend className="flabel" style={{ padding: 0 }}>Pointure (EU)</legend>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 6 }}>
            {sizes.map((s) => (
              <label key={s} className="szf">
                <input className="sr" type="checkbox" name="pointure" value={formatSize(s).replace(",", ".")} defaultChecked={query.sizes.includes(s)} />
                {formatSize(s)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="fgroup">
        <label className="fchk">
          <input type="checkbox" name="dispo" value="1" defaultChecked={query.availableOnly} />
          Disponible maintenant
        </label>
      </div>

      {!autoSubmit && (
        <button type="submit" className="btn btn-ink" style={{ width: "100%", marginTop: 8 }}>
          Afficher les résultats{resultCount >= 0 ? ` (${resultCount})` : ""}
        </button>
      )}
    </form>
  );
}

/** Mobile : le bouton « Filtres » déplie le formulaire sous la barre. */
export function MobileFilters({ children, activeCount }: { children: ReactNode; activeCount: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-light"
        aria-expanded={open}
        aria-controls="mobile-filters"
        onClick={() => setOpen((o) => !o)}
        style={{ minHeight: 44, padding: "0 16px", fontSize: 13.5 }}
      >
        <IconFilters size={17} />
        Filtres{activeCount > 0 ? ` (${activeCount})` : ""}
      </button>
      {open && (
        <div
          id="mobile-filters"
          style={{ gridColumn: "1 / -1", order: 3, flexBasis: "100%", background: "var(--surface)", borderRadius: 24, padding: "16px 18px 20px", boxShadow: "0 1px 2px rgba(0,0,0,.06)" }}
        >
          {children}
        </div>
      )}
    </>
  );
}

/** Tri : navigue en conservant les autres réglages. */
export function SortSelect({ value, idPrefix, className, style }: { value: CatalogSort; idPrefix: string; className?: string; style?: React.CSSProperties }) {
  const router = useRouter();
  return (
    <>
      <label htmlFor={`${idPrefix}-tri`} className="sr">Trier par</label>
      <select
        id={`${idPrefix}-tri`}
        className={`sel ${className ?? ""}`}
        style={style}
        value={value}
        onChange={(e) => {
          const params = new URLSearchParams(window.location.search);
          if (e.target.value === "popularite") params.delete("tri");
          else params.set("tri", e.target.value);
          const qs = params.toString();
          router.push(qs ? `/catalogue?${qs}` : "/catalogue");
        }}
      >
        {SORTS.map((s) => (
          <option key={s} value={s}>{SORT_LABELS[s]}</option>
        ))}
      </select>
    </>
  );
}
