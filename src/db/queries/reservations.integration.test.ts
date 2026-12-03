/**
 * Tests d'intégration de la réservation, contre la base Neon de .env.local.
 *
 * - Bloc 1 : chaque test s'exécute dans une transaction ANNULÉE à la fin (rien n'est écrit).
 * - Bloc 2 (concurrence) : nécessite des transactions réellement validées. Désactivé par défaut ;
 *   activer avec ALLOW_COMMIT_TESTS=1. Il crée ses propres lignes et ne supprime que celles-là.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { interruptExpiredOrders } from "@/db/queries/orders-expiry";
import { reserveOrder, reserveOrderInTx, type ReserveOrderInput } from "@/db/queries/reservations";
import {
  brands,
  categories,
  costLines,
  customers,
  orderEvents,
  orderItems,
  orders,
  productSizes,
  products,
} from "@/db/schema";

class Rollback extends Error {}

/** Exécute `fn` dans une transaction toujours annulée. */
async function inRollback(fn: (tx: TxClient) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

const phone = () => `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

type Seed = { productId: string; sizeId: string; brandId: string; categoryId: string };

async function seedProduct(
  tx: TxClient,
  opts: { stock: number; price?: number; purchase?: number; fees?: number[]; hidden?: boolean },
): Promise<Seed> {
  const tag = randomUUID().slice(0, 8);
  const [brand] = await tx.insert(brands).values({ name: `Marque ${tag}` }).returning({ id: brands.id });
  const [category] = await tx.insert(categories).values({ name: `Cat ${tag}` }).returning({ id: categories.id });
  const [product] = await tx
    .insert(products)
    .values({
      slug: `test-${tag}`,
      name: `Air Test ${tag}`,
      brandId: brand.id,
      categoryId: category.id,
      salePriceFcfa: opts.price ?? 65_000,
      purchasePriceFcfa: opts.purchase ?? 40_000,
      isHidden: opts.hidden ?? false,
    })
    .returning({ id: products.id });
  for (const [i, amount] of (opts.fees ?? []).entries()) {
    await tx.insert(costLines).values({ productId: product.id, label: `Frais ${i + 1}`, amountFcfa: amount });
  }
  const [size] = await tx
    .insert(productSizes)
    .values({ productId: product.id, sizeX10: 405, stock: opts.stock })
    .returning({ id: productSizes.id });
  return { productId: product.id, sizeId: size.id, brandId: brand.id, categoryId: category.id };
}

const order = (over: Partial<ReserveOrderInput> & Pick<ReserveOrderInput, "productSizeIds">): ReserveOrderInput => ({
  phoneE164: phone(),
  firstName: "Ama",
  lastName: "Koffi",
  deviceId: randomUUID(),
  ...over,
});

describe("reserveOrderInTx (transaction annulée)", () => {
  it("réserve une paire : commande en attente, 12 h, prix de revient = achat + frais", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 2, fees: [1_500, 2_500] });
      const result = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      if (!result.ok) throw new Error(`échec inattendu : ${result.reason}`);

      expect(result.reference).toMatch(/^MBZ-[A-Z2-9]{6}$/);
      expect(result.trackingToken).toHaveLength(43);
      expect(result.totalFcfa).toBe(65_000);

      const hours = (result.expiresAt.getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(11.9);
      expect(hours).toBeLessThanOrEqual(12.01);

      const [o] = await tx.select().from(orders).where(eq(orders.id, result.orderId));
      expect(o.status).toBe("pending_payment");
      expect(o.totalFcfa).toBe(o.subtotalFcfa - o.discountFcfa);

      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, result.orderId));
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ state: "reserved", unitPriceFcfa: 65_000, unitCostFcfa: 44_000, sizeX10: 405 });

      const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, result.orderId));
      expect(events.map((e) => e.type)).toEqual(["created"]);
    });
  });

  it("la dernière paire ne peut être réservée que par un seul client", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 1 });
      const first = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      const second = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      expect(first.ok).toBe(true);
      expect(second).toEqual({ ok: false, reason: "unavailable", unavailableSizeIds: [s.sizeId] });
    });
  });

  it("2 paires de la même pointure avec 1 seule en stock : refusé", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 1 });
      const r = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId, s.sizeId] }));
      expect(r).toMatchObject({ ok: false, reason: "unavailable" });
    });
  });

  it("refuse tout si UNE paire manque : aucune commande n'est créée", async () => {
    await inRollback(async (tx) => {
      const ok = await seedProduct(tx, { stock: 5 });
      const empty = await seedProduct(tx, { stock: 0 });
      const input = order({ productSizeIds: [ok.sizeId, empty.sizeId] });
      const r = await reserveOrderInTx(tx, input);
      expect(r).toMatchObject({ ok: false, reason: "unavailable", unavailableSizeIds: [empty.sizeId] });

      const [c] = await tx.select().from(customers).where(eq(customers.phoneE164, input.phoneE164));
      const created = await tx.select().from(orders).where(eq(orders.customerId, c.id));
      expect(created).toHaveLength(0);
    });
  });

  it("une réservation expirée cesse de compter immédiatement, sans cron", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 1 });
      const first = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      if (!first.ok) throw new Error("setup");

      // Avant expiration : la paire est prise.
      expect(await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }))).toMatchObject({ reason: "unavailable" });

      // La réservation expire (le statut reste « En attente » : le cron n'a pas tourné).
      await tx.execute(sql`UPDATE orders SET reserved_at = now() - interval '13 hours',
                           expires_at = now() - interval '1 hour' WHERE id = ${first.orderId}`);
      const [still] = await tx.select().from(orders).where(eq(orders.id, first.orderId));
      expect(still.status).toBe("pending_payment");

      const second = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      expect(second.ok).toBe(true);
    });
  });

  it("3 paires réservées AU TOTAL par numéro, toutes commandes confondues", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 10 });
      const p = phone();
      const base = { phoneE164: p };
      expect((await reserveOrderInTx(tx, order({ ...base, productSizeIds: [s.sizeId, s.sizeId] }))).ok).toBe(true);
      expect(await reserveOrderInTx(tx, order({ ...base, productSizeIds: [s.sizeId, s.sizeId] }))).toEqual({
        ok: false,
        reason: "phone_limit",
        remainingPairsForPhone: 1,
      });
      expect((await reserveOrderInTx(tx, order({ ...base, productSizeIds: [s.sizeId] }))).ok).toBe(true);
      expect(await reserveOrderInTx(tx, order({ ...base, productSizeIds: [s.sizeId] }))).toMatchObject({
        reason: "phone_limit",
        remainingPairsForPhone: 0,
      });
    });
  });

  it("une commande expirée libère le quota du numéro et passe en « Interrompue » au passage", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 10 });
      const p = phone();
      const first = await reserveOrderInTx(tx, order({ phoneE164: p, productSizeIds: [s.sizeId, s.sizeId, s.sizeId] }));
      if (!first.ok) throw new Error("setup");
      expect(await reserveOrderInTx(tx, order({ phoneE164: p, productSizeIds: [s.sizeId] }))).toMatchObject({ reason: "phone_limit" });

      await tx.execute(sql`UPDATE orders SET reserved_at = now() - interval '13 hours',
                           expires_at = now() - interval '1 hour' WHERE id = ${first.orderId}`);
      expect((await reserveOrderInTx(tx, order({ phoneE164: p, productSizeIds: [s.sizeId] }))).ok).toBe(true);

      const [old] = await tx.select().from(orders).where(eq(orders.id, first.orderId));
      expect(old).toMatchObject({ status: "interrupted", interruptedReason: "expired" });
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, first.orderId));
      expect(items.every((i) => i.state === "released")).toBe(true);
    });
  });

  it("un paiement validé n'est plus une réservation (ne compte plus dans les 3 paires)", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 10 });
      const p = phone();
      const first = await reserveOrderInTx(tx, order({ phoneE164: p, productSizeIds: [s.sizeId, s.sizeId, s.sizeId] }));
      if (!first.ok) throw new Error("setup");
      await tx.execute(sql`UPDATE orders SET status = 'paid', paid_at = now() WHERE id = ${first.orderId}`);
      await tx.execute(sql`UPDATE order_items SET state = 'sold' WHERE order_id = ${first.orderId}`);
      expect((await reserveOrderInTx(tx, order({ phoneE164: p, productSizeIds: [s.sizeId] }))).ok).toBe(true);
    });
  });

  it("3 commandes par appareil sur 24 h", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 20 });
      const deviceId = randomUUID();
      for (let i = 0; i < 3; i++) {
        expect((await reserveOrderInTx(tx, order({ deviceId, productSizeIds: [s.sizeId] }))).ok).toBe(true);
      }
      expect(await reserveOrderInTx(tx, order({ deviceId, productSizeIds: [s.sizeId] }))).toMatchObject({
        reason: "device_limit",
      });
    });
  });

  it("refuse un numéro bloqué, un produit masqué et des entrées invalides", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 5 });
      const hidden = await seedProduct(tx, { stock: 5, hidden: true });
      const blocked = phone();
      const [c] = await tx.insert(customers).values({ phoneE164: blocked }).returning({ id: customers.id });
      await tx.execute(sql`INSERT INTO "user"(id, name, email, role) VALUES ('t-admin', 'T', ${`t-${randomUUID()}@x.invalid`}, 'admin')`);
      await tx.execute(sql`UPDATE customers SET blocked_at = now(), blocked_by = 't-admin' WHERE id = ${c.id}`);

      expect(await reserveOrderInTx(tx, order({ phoneE164: blocked, productSizeIds: [s.sizeId] }))).toMatchObject({ reason: "phone_blocked" });
      expect(await reserveOrderInTx(tx, order({ productSizeIds: [hidden.sizeId] }))).toMatchObject({ reason: "unavailable" });
      expect(await reserveOrderInTx(tx, order({ phoneE164: "0112345678", productSizeIds: [s.sizeId] }))).toMatchObject({ reason: "invalid_phone" });
      expect(await reserveOrderInTx(tx, order({ firstName: "  ", productSizeIds: [s.sizeId] }))).toMatchObject({ reason: "invalid_name" });
      expect(await reserveOrderInTx(tx, order({ productSizeIds: ["pas-un-uuid"] }))).toMatchObject({ reason: "unknown_size" });
      expect(await reserveOrderInTx(tx, order({ productSizeIds: [randomUUID()] }))).toMatchObject({ reason: "unknown_size" });
      expect(await reserveOrderInTx(tx, order({ productSizeIds: [] }))).toMatchObject({ reason: "empty_order" });
      expect(await reserveOrderInTx(tx, order({ productSizeIds: Array(4).fill(s.sizeId) }))).toMatchObject({ reason: "order_too_large" });
    });
  });

  it("interruptExpiredOrders ne touche que les commandes expirées", async () => {
    await inRollback(async (tx) => {
      const s = await seedProduct(tx, { stock: 5 });
      const expired = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      const live = await reserveOrderInTx(tx, order({ productSizeIds: [s.sizeId] }));
      if (!expired.ok || !live.ok) throw new Error("setup");
      await tx.execute(sql`UPDATE orders SET reserved_at = now() - interval '13 hours',
                           expires_at = now() - interval '1 hour' WHERE id = ${expired.orderId}`);
      const ids = await interruptExpiredOrders(tx);
      expect(ids).toContain(expired.orderId);
      expect(ids).not.toContain(live.orderId);
      const [l] = await tx.select().from(orders).where(eq(orders.id, live.orderId));
      expect(l.status).toBe("pending_payment");
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Concurrence : transactions réellement validées (ALLOW_COMMIT_TESTS=1).
// ─────────────────────────────────────────────────────────────────────────────
describe.skipIf(!process.env.ALLOW_COMMIT_TESTS)("réservations concurrentes (données validées puis nettoyées)", () => {
  const created = { productIds: [] as string[], brandIds: [] as string[], categoryIds: [] as string[], phones: [] as string[] };

  afterAll(async () => {
    // Nettoyage strictement limité aux lignes créées ici. `order_events` est en ajout seul :
    // on suspend son trigger le temps de la transaction (DDL transactionnel) puis on le vérifie.
    await withTransaction(async (tx) => {
      const custs = created.phones.length
        ? await tx.select({ id: customers.id }).from(customers).where(inArray(customers.phoneE164, created.phones))
        : [];
      const custIds = custs.map((c) => c.id);
      await tx.execute(sql`ALTER TABLE order_events DISABLE TRIGGER order_events_append_only`);
      if (custIds.length) {
        const os = await tx.select({ id: orders.id }).from(orders).where(inArray(orders.customerId, custIds));
        const oIds = os.map((o) => o.id);
        if (oIds.length) {
          await tx.delete(orderEvents).where(inArray(orderEvents.orderId, oIds));
          await tx.delete(orderItems).where(inArray(orderItems.orderId, oIds));
          await tx.delete(orders).where(inArray(orders.id, oIds));
        }
        await tx.delete(customers).where(inArray(customers.id, custIds));
      }
      await tx.execute(sql`ALTER TABLE order_events ENABLE TRIGGER order_events_append_only`);
      if (created.productIds.length) {
        await tx.delete(productSizes).where(inArray(productSizes.productId, created.productIds));
        await tx.delete(products).where(inArray(products.id, created.productIds));
      }
      if (created.brandIds.length) await tx.delete(brands).where(inArray(brands.id, created.brandIds));
      if (created.categoryIds.length) await tx.delete(categories).where(inArray(categories.id, created.categoryIds));
    });
    const [t] = (await withTransaction((tx) =>
      tx.execute<{ tgenabled: string }>(sql`SELECT tgenabled FROM pg_trigger WHERE tgname = 'order_events_append_only'`),
    )).rows;
    expect(t.tgenabled).toBe("O"); // le trigger d'audit est bien réactivé
  });

  async function committedSeed(stock: number, sizes = 1): Promise<{ sizeIds: string[] }> {
    return withTransaction(async (tx) => {
      const s = await seedProduct(tx, { stock });
      created.productIds.push(s.productId);
      created.brandIds.push(s.brandId);
      created.categoryIds.push(s.categoryId);
      const sizeIds = [s.sizeId];
      for (let i = 1; i < sizes; i++) {
        const [extra] = await tx
          .insert(productSizes)
          .values({ productId: s.productId, sizeX10: 405 + 5 * i, stock })
          .returning({ id: productSizes.id });
        sizeIds.push(extra.id);
      }
      return { sizeIds };
    });
  }

  const track = (input: ReserveOrderInput) => {
    created.phones.push(input.phoneE164);
    return input;
  };

  it("6 clients simultanés, 1 seule paire : exactement 1 réservation, jamais de double vente", async () => {
    const { sizeIds } = await committedSeed(1);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => reserveOrder(track(order({ productSizeIds: [sizeIds[0]] })))),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "unavailable")).toHaveLength(5);

    const rows = await withTransaction((tx) =>
      tx.execute<{ n: number }>(sql`SELECT count(*)::int n FROM order_items WHERE product_size_id = ${sizeIds[0]} AND state = 'reserved'`),
    );
    expect(rows.rows[0].n).toBe(1);
  });

  it("2 commandes simultanées du même numéro sur des pointures différentes : 3 paires max au total", async () => {
    const { sizeIds } = await committedSeed(10, 2);
    const p = phone();
    const results = await Promise.all([
      reserveOrder(track(order({ phoneE164: p, productSizeIds: [sizeIds[0], sizeIds[0]] }))),
      reserveOrder(track(order({ phoneE164: p, productSizeIds: [sizeIds[1], sizeIds[1]] }))),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "phone_limit")).toHaveLength(1);
  });

  it("commandes croisées (A: x puis y, B: y puis x) : pas d'interblocage", async () => {
    const { sizeIds } = await committedSeed(5, 2);
    const [x, y] = sizeIds;
    const results = await Promise.all([
      reserveOrder(track(order({ productSizeIds: [x, y] }))),
      reserveOrder(track(order({ productSizeIds: [y, x] }))),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
  });
});
