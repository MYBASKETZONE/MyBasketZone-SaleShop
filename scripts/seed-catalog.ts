/**
 * Peuple la base avec des fiches de TEST à partir d'un dossier de photos :
 * un sous-dossier = une paire (le nom du dossier donne le nom de la fiche, SANS la marque : les cartes l'affichent déjà devant).
 *
 *   npm run seed:catalog -- /chemin/vers/MBZ-shoes
 *
 * - Les photos sont envoyées sur Cloudinary (dossier mybasketzone/products), signature côté serveur.
 * - Prix, pointures et quantités sont tirés au hasard (graine fixe : même résultat à chaque lancement).
 * - Une fiche dont le nom existe déjà (non archivée) est sautée : le script peut être relancé sans doublon.
 * - Les fiches sont créées VISIBLES, via `createProduct` (journal d'audit et mouvements de stock inclus).
 * - Après l'exécution, vider le cache du catalogue (redémarrer le serveur de développement).
 */
import { readdir, readFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import { and, eq, isNull, sql } from "drizzle-orm";

import { getDb, withTransaction } from "@/db/client";
import { brands, categories, products, user } from "@/db/schema";
import { createProduct } from "@/db/queries/products";
import { createUploadSignature, getCloudinaryConfig } from "@/lib/cloudinary";
import { MAX_PHOTOS, type PhotoInput } from "@/lib/rules/photos";

type Entry = {
  dir: string;
  name: string;
  brand: string;
  category: "Streetwear" | "Casual" | "Classic";
  /** Fourchette de prix de vente (FCFA). */
  price: [number, number];
};

const STANDARD: [number, number] = [45_000, 85_000];
const PREMIUM: [number, number] = [90_000, 150_000];

/** Dossiers déjà présents dans la base avec leurs photos (Air force, Air max TN, Samba) : non listés. */
const ENTRIES: Entry[] = [
  { dir: "Adida campus", name: "Campus", brand: "Adidas", category: "Casual", price: STANDARD },
  { dir: "Converse chuck Taylor", name: "Chuck Taylor", brand: "Converse", category: "Classic", price: [35_000, 60_000] },
  { dir: "Dr Martens Quad", name: "Quad", brand: "Dr. Martens", category: "Streetwear", price: PREMIUM },
  { dir: "Jordan retro 4 military black", name: "Retro 4 Military Black", brand: "Jordan", category: "Streetwear", price: PREMIUM },
  { dir: "New Balance 530", name: "530", brand: "New Balance", category: "Streetwear", price: STANDARD },
  { dir: "nike sb dunk low panda", name: "SB Dunk Low Panda", brand: "Nike", category: "Streetwear", price: STANDARD },
  { dir: "Nike Shox TL Skepta", name: "Shox TL Skepta", brand: "Nike", category: "Streetwear", price: PREMIUM },
  { dir: "nocta hot white", name: "NOCTA Hot White", brand: "Nike", category: "Streetwear", price: PREMIUM },
  { dir: "Numeris Acrylic black", name: "Acrylic Black", brand: "Numeris", category: "Streetwear", price: STANDARD },
  { dir: "Palmer Bold Loafer blackwhite", name: "Bold Loafer Black White", brand: "Palmer", category: "Classic", price: PREMIUM },
  { dir: "Puma suède XL classic", name: "Suède XL Classic", brand: "Puma", category: "Classic", price: [40_000, 70_000] },
  { dir: "Rick Owens Jumbo lace low", name: "Jumbo Lace Low", brand: "Rick Owens", category: "Streetwear", price: PREMIUM },
  { dir: "Timberland", name: "Boot Wheat", brand: "Timberland", category: "Classic", price: STANDARD },
  { dir: "Vans damier", name: "Damier", brand: "Vans", category: "Casual", price: [35_000, 60_000] },
  { dir: "Vans KNU", name: "KNU", brand: "Vans", category: "Casual", price: [40_000, 70_000] },
  { dir: "Vans old skool", name: "Old Skool", brand: "Vans", category: "Casual", price: [35_000, 60_000] },
];

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const IMAGE_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

async function upload(file: string): Promise<PhotoInput> {
  const config = getCloudinaryConfig();
  if (!config) throw new Error("Variables CLOUDINARY_* manquantes dans .env.local.");
  const signed = createUploadSignature(config);
  const form = new FormData();
  form.set("file", new Blob([await readFile(file)], { type: IMAGE_TYPES[extname(file).toLowerCase()] }), basename(file));
  form.set("api_key", signed.apiKey);
  form.set("timestamp", String(signed.timestamp));
  form.set("folder", signed.folder);
  form.set("signature", signed.signature);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`, { method: "POST", body: form });
  const body = (await res.json()) as { secure_url?: string; public_id?: string; error?: { message: string } };
  if (!res.ok || !body.secure_url || !body.public_id) {
    throw new Error(`Envoi refusé pour ${basename(file)} : ${body.error?.message ?? res.status}`);
  }
  return { url: body.secure_url, publicId: body.public_id, label: null };
}

async function main() {
  const root = process.argv[2];
  if (!root) {
    console.error("Usage : npm run seed:catalog -- /chemin/vers/le/dossier-de-photos");
    process.exit(1);
  }
  const db = getDb();
  const [actor] = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin")).limit(1);
  if (!actor) throw new Error("Aucun compte Administrateur : créez-le d'abord (npm run admin:create).");

  const random = rng(20261201);
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const round500 = (n: number) => Math.round(n / 500) * 500;

  const refIds = async (table: typeof brands | typeof categories, name: string): Promise<string> => {
    const [row] = await db.select({ id: table.id }).from(table).where(eq(table.name, name));
    if (row) return row.id;
    const [created] = await db.insert(table).values({ name }).returning({ id: table.id });
    console.log(`  + ${table === brands ? "marque" : "catégorie"} « ${name} » créée`);
    return created.id;
  };

  let created = 0;
  for (const [index, entry] of ENTRIES.entries()) {
    // Tirages faits AVANT les éventuels sauts : une fiche garde les mêmes valeurs si on relance.
    const sale = round500(between(entry.price[0], entry.price[1]));
    const purchase = round500(sale * (0.55 + random() * 0.15));
    const fee = random() < 0.5 ? round500(between(1000, 3000)) : 0;
    const wanted = between(5, 8);
    const pool = Array.from({ length: 17 }, (_, i) => 380 + i * 5); // 38 à 46, demi-pointures comprises
    const sizes: number[] = [];
    while (sizes.length < wanted) {
      const [pick] = pool.splice(Math.floor(random() * pool.length), 1);
      sizes.push(pick);
    }
    sizes.sort((a, b) => a - b);
    // Cas limites volontaires pour les tests : quelques fiches presque épuisées.
    const quantities = sizes.map((): number => (index % 5 === 2 ? between(0, 1) : between(1, 4)));

    const [existing] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.name, entry.name), isNull(products.archivedAt)));
    if (existing) {
      console.log(`= ${entry.name} : déjà présente, sautée`);
      continue;
    }

    const files = (await readdir(join(root, entry.dir)))
      .filter((f) => extname(f).toLowerCase() in IMAGE_TYPES)
      .sort()
      .slice(0, MAX_PHOTOS);
    if (files.length === 0) {
      console.log(`! ${entry.dir} : aucune photo, sautée`);
      continue;
    }

    console.log(`→ ${entry.name} : envoi de ${files.length} photo(s)…`);
    const images: PhotoInput[] = [];
    for (const f of files) images.push(await upload(join(root, entry.dir, f)));

    const result = await withTransaction(async (tx) =>
      createProduct(tx, actor.id, {
        requestedHidden: false,
        images,
        draft: {
          name: entry.name,
          brandId: await refIds(brands, entry.brand),
          categoryId: await refIds(categories, entry.category),
          salePriceFcfa: sale,
          purchasePriceFcfa: purchase,
          fees: fee > 0 ? [{ label: "Transport", amountFcfa: fee }] : [],
          sizes: sizes.map((sizeX10, i) => ({ sizeX10, quantity: quantities[i] })),
        },
      }),
    );
    if (!result.ok) {
      console.error(`✗ ${entry.name} : refusée (${result.reason}) ${result.details?.join(", ") ?? ""}`);
      console.error(`  Photos déjà envoyées : ${images.map((i) => i.publicId).join(", ")}`);
      continue;
    }
    created++;
    console.log(`  ✓ ${sale} FCFA (achat ${purchase}), pointures ${sizes.join(" ")} — qtés ${quantities.join(" ")}`);
  }

  const [{ n }] = (await db.execute(sql`select count(*)::int n from products where archived_at is null and not is_hidden`)).rows as { n: number }[];
  console.log(`\nTerminé : ${created} fiche(s) créée(s). Produits visibles au total : ${n}.`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
