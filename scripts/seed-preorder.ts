/**
 * Crée une campagne de précommande de TEST, publiée et ouverte 7 jours, sur deux modèles existants du catalogue.
 *
 *   npm run seed:preorder
 *
 * Utile pour essayer la page /precommande/<adresse>, le panier et la commande. Ne fait rien si une campagne
 * « Drop test » existe déjà. On la clôture ensuite depuis Précommandes (Clôturer la campagne).
 */
import { and, eq, ilike, isNull } from "drizzle-orm";

import { getDb, withTransaction } from "@/db/client";
import { createCampaign, setCampaignStatus } from "@/db/queries/preorders";
import { preorderCampaigns, products, user } from "@/db/schema";

const NAME = "Drop test · précommande";

async function main() {
  const db = getDb();
  const [existing] = await db.select({ slug: preorderCampaigns.slug }).from(preorderCampaigns).where(eq(preorderCampaigns.name, NAME));
  if (existing) return console.log(`Déjà présente : /precommande/${existing.slug}`);
  const [actor] = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin")).limit(1);
  if (!actor) throw new Error("Aucun compte Administrateur.");

  const pick = async (like: string) => {
    const [p] = await db.select({ id: products.id, sale: products.salePriceFcfa, purchase: products.purchasePriceFcfa }).from(products).where(and(ilike(products.name, like), isNull(products.archivedAt)));
    if (!p) throw new Error(`Modèle introuvable : ${like}`);
    return p;
  };
  const nb = await pick("530");
  const jordan = await pick("%Military Black%");
  const now = Date.now();
  const r = await withTransaction(async (tx) => {
    const created = await createCampaign(tx, actor.id, {
      name: NAME,
      startsAt: new Date(now - 3_600_000),
      endsAt: new Date(now + 7 * 24 * 3_600_000),
      terms: "",
      fees: [{ label: "Transport", amountFcfa: 3000 }],
      allowPromo: false,
      newModels: [],
      products: [
        { productId: nb.id, priceFcfa: Math.round((nb.sale * 0.9) / 500) * 500, purchasePriceFcfa: nb.purchase, quotas: [{ sizeX10: 420, quota: 4 }, { sizeX10: 425, quota: 3 }, { sizeX10: 430, quota: 2 }, { sizeX10: 440, quota: 1 }] },
        { productId: jordan.id, priceFcfa: Math.round((jordan.sale * 0.9) / 500) * 500, purchasePriceFcfa: jordan.purchase, quotas: [{ sizeX10: 410, quota: 3 }, { sizeX10: 420, quota: 3 }, { sizeX10: 430, quota: 2 }] },
      ],
    });
    if (!created.ok) throw new Error(`Création refusée : ${created.reason}`);
    const published = await setCampaignStatus(tx, actor.id, created.id, "active");
    if (!published.ok) throw new Error("Publication refusée");
    return created;
  });
  console.log(`Campagne créée et publiée : /precommande/${r.slug}`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
