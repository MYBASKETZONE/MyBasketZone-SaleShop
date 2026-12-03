import type { DuplicateDecision, ImportProduct } from "./import";

export type ImportPayload = {
  fileName: string;
  products: ImportProduct[];
  decisions: Record<string, DuplicateDecision>;
  skippedLines: number;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const DECISIONS = new Set(["skip", "price", "create"]);

/** Vérifie la FORME des données de l'import ; le fond est revérifié par `runInitialImport`. */
export function parseImportPayload(input: unknown): ImportPayload | null {
  if (!isObject(input) || !isText(input.fileName, 200) || !Array.isArray(input.products)) return null;
  if (input.products.length === 0 || input.products.length > 1000) return null;
  if (typeof input.skippedLines !== "number" || !Number.isSafeInteger(input.skippedLines) || input.skippedLines < 0) return null;
  const products: ImportProduct[] = [];
  for (const p of input.products) {
    if (!isObject(p) || !isText(p.key, 400) || !isText(p.name, 200) || !isText(p.brand, 100) || !isText(p.category, 100)) return null;
    if (typeof p.salePriceFcfa !== "number" || typeof p.purchasePriceFcfa !== "number") return null;
    if (!Array.isArray(p.sizes) || p.sizes.length > 60 || !Array.isArray(p.lines) || p.lines.length > 200) return null;
    const sizes = [];
    for (const s of p.sizes) {
      if (!isObject(s) || typeof s.sizeX10 !== "number" || typeof s.quantity !== "number") return null;
      sizes.push({ sizeX10: s.sizeX10, quantity: s.quantity });
    }
    products.push({
      key: p.key,
      name: p.name,
      brand: p.brand,
      category: p.category,
      salePriceFcfa: p.salePriceFcfa,
      purchasePriceFcfa: p.purchasePriceFcfa,
      sizes,
      lines: p.lines.filter((l): l is number => typeof l === "number"),
    });
  }
  const decisions: Record<string, DuplicateDecision> = {};
  if (input.decisions !== undefined) {
    if (!isObject(input.decisions)) return null;
    for (const [k, v] of Object.entries(input.decisions)) {
      if (typeof v !== "string" || !DECISIONS.has(v)) return null;
      decisions[k] = v as DuplicateDecision;
    }
  }
  return { fileName: input.fileName, products, decisions, skippedLines: input.skippedLines };
}
