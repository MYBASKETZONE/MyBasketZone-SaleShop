import { describe, expect, it } from "vitest";

import { averageRating, canEditReview, detectFlags, editableUntil, flagLabel, highlightRanges, reviewerName, reviewTexts, statusForFlags, validateReview } from "./review";

const WORDS = ["arnaque", "escroc", "faux", "contrefaçon"];

describe("filtres automatiques", () => {
  it("un texte normal ne déclenche rien", () => {
    expect(detectFlags("Très belles paires, livraison rapide. Taille 42 parfaite, prix 65 000 FCFA.", WORDS)).toEqual([]);
  });
  it("détecte les numéros de téléphone sous toutes leurs écritures", () => {
    expect(detectFlags("écrivez-moi au 97 12 45 80", WORDS)).toEqual(["phone"]);
    expect(detectFlags("whatsapp +229 01 97.12.45.80", WORDS)).toEqual(["phone"]);
    expect(detectFlags("0197124580", WORDS)).toEqual(["phone"]);
    expect(detectFlags("commande 3 paires taille 41 pour 12 000", WORDS)).toEqual([]);
  });
  it("détecte les liens et noms de domaine", () => {
    expect(detectFlags("voir https://exemple.com/x", WORDS)).toEqual(["link"]);
    expect(detectFlags("sur www.boutique.bj", WORDS)).toEqual(["link"]);
    expect(detectFlags("rejoignez wa.me/22997124580", WORDS)).toContain("link");
  });
  it("détecte les mots interdits (accents, casse, pluriel) sans fausse alerte sur un mot plus long", () => {
    expect(detectFlags("C'est une ARNAQUE", WORDS)).toEqual(["word:arnaque"]);
    expect(detectFlags("des contrefacons partout", WORDS)).toEqual(["word:contrefaçon"]);
    expect(detectFlags("fauxpas et escrocs", WORDS)).toEqual(["word:escroc"]);
    expect(detectFlags("faux-pas", WORDS)).toEqual(["word:faux"]);
    expect(detectFlags("fauxpas", WORDS)).toEqual([]);
  });
  it("libellés et statut", () => {
    expect(flagLabel("phone")).toBe("Numéro de téléphone détecté");
    expect(flagLabel("word:arnaque")).toBe("Mot de la liste noire");
    expect(statusForFlags([])).toBe("published");
    expect(statusForFlags(["link"])).toBe("pending");
  });
  it("surligne les passages litigieux", () => {
    const text = "Paires authentiques. Écrivez-moi au 97 12 45 80, ce n'est pas une arnaque.";
    const ranges = highlightRanges(text, WORDS);
    expect(ranges.map((r) => text.slice(r.start, r.end).trim())).toEqual(["97 12 45 80", "arnaque"]);
  });
});

const IDS = ["a1", "b2"];
const good = { items: [{ orderItemId: "a1", rating: 5, fit: "normal", comment: " Top " }, { orderItemId: "b2", rating: 4, fit: "small", comment: "" }], orderRating: 5, orderComment: null };

describe("validateReview", () => {
  it("accepte un avis complet et nettoie les commentaires", () => {
    const r = validateReview(good, IDS);
    expect(r).toEqual({ ok: true, values: { items: [{ orderItemId: "a1", rating: 5, fit: "normal", comment: "Top" }, { orderItemId: "b2", rating: 4, fit: "small", comment: null }], orderRating: 5, orderComment: null } });
    if (r.ok) expect(reviewTexts(r.values)).toBe("Top");
  });
  it("refuse une paire manquante, inconnue ou notée deux fois", () => {
    expect(validateReview({ ...good, items: [good.items[0]] }, IDS).ok).toBe(false);
    expect(validateReview({ ...good, items: [good.items[0], { ...good.items[1], orderItemId: "zz" }] }, IDS).ok).toBe(false);
    expect(validateReview({ ...good, items: [good.items[0], good.items[0]] }, IDS).ok).toBe(false);
  });
  it("refuse une note, une taille ou un commentaire invalides", () => {
    expect(validateReview({ ...good, items: [{ ...good.items[0], rating: 6 }, good.items[1]] }, IDS).ok).toBe(false);
    expect(validateReview({ ...good, items: [{ ...good.items[0], rating: 4.5 }, good.items[1]] }, IDS).ok).toBe(false);
    expect(validateReview({ ...good, items: [{ ...good.items[0], fit: "huge" }, good.items[1]] }, IDS).ok).toBe(false);
    expect(validateReview({ ...good, orderRating: 0 }, IDS).ok).toBe(false);
    expect(validateReview({ ...good, orderComment: "x".repeat(601) }, IDS).ok).toBe(false);
    expect(validateReview({ items: "non", orderRating: 5, orderComment: null }, IDS).ok).toBe(false);
  });
});

describe("fenêtre de modification et affichage", () => {
  const created = new Date("2026-12-01T10:00:00Z");
  const until = editableUntil(created);
  it("60 jours", () => {
    expect(until.toISOString()).toBe("2027-01-30T10:00:00.000Z");
    expect(canEditReview({ status: "published", editableUntil: until }, new Date("2027-01-30T09:00:00Z"))).toBe(true);
    expect(canEditReview({ status: "published", editableUntil: until }, new Date("2027-01-30T11:00:00Z"))).toBe(false);
  });
  it("un avis rejeté ou masqué ne se modifie pas", () => {
    expect(canEditReview({ status: "pending", editableUntil: until }, created)).toBe(true);
    expect(canEditReview({ status: "rejected", editableUntil: until }, created)).toBe(false);
    expect(canEditReview({ status: "hidden", editableUntil: until }, created)).toBe(false);
  });
  it("nom affiché et moyenne", () => {
    expect(reviewerName("Fifamè", "Dossou")).toBe("Fifamè D.");
    expect(reviewerName("Aïcha Marie", "bello")).toBe("Aïcha B.");
    expect(averageRating([5, 4, 5])).toBe("4,7");
    expect(averageRating([])).toBeNull();
  });
});
