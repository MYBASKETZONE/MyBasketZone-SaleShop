/** Équipe et numéros bloqués, contre la base Neon de .env.local, dans des transactions ANNULÉES. */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { blockNumberInTx, listBlockedNumbers, listSuspectNumbers, unblockNumberInTx } from "@/db/queries/blocked";
import { changeRoleInTx, listTeam, setActiveInTx } from "@/db/queries/team";

class Rollback extends Error {}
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

async function addUser(tx: TxClient, role: string, banned = false) {
  const id = randomUUID();
  await tx.execute(sql`INSERT INTO "user" (id, name, email, role, banned, email_verified) VALUES (${id}, ${"Test " + id.slice(0, 4)}, ${id + "@test.local"}, ${role}, ${banned}, true)`);
  return id;
}

describe("équipe", () => {
  it("change un rôle, refuse de retirer le dernier administrateur actif, désactive et ferme les sessions", async () => {
    await inRollback(async (tx) => {
      // Rien d'autre qu'un administrateur actif : le nôtre (les administrateurs réels sont mis de côté pour ce test).
      await tx.execute(sql`UPDATE "user" SET banned = true WHERE role = 'admin'`);
      const actor = await addUser(tx, "admin");
      const flow = await addUser(tx, "flow");
      const lone = await addUser(tx, "admin");
      expect(await changeRoleInTx(tx, actor, flow, "accounting")).toEqual({ ok: true });
      expect((await listTeam(tx)).find((m) => m.id === flow)?.role).toBe("accounting");
      expect(await changeRoleInTx(tx, actor, actor, "flow")).toMatchObject({ ok: false, message: expect.stringContaining("propre rôle") });

      // Deux administrateurs actifs (actor, lone) : on peut en rétrograder un, pas le dernier.
      expect(await changeRoleInTx(tx, actor, lone, "flow")).toEqual({ ok: true });
      const other = await addUser(tx, "admin");
      expect(await setActiveInTx(tx, actor, other, false)).toEqual({ ok: true });
      expect(await setActiveInTx(tx, other, actor, false)).toMatchObject({ ok: false });

      await tx.execute(sql`INSERT INTO session (id, expires_at, token, user_id) VALUES (${randomUUID()}, now() + interval '1 day', ${randomUUID()}, ${flow})`);
      expect(await setActiveInTx(tx, actor, flow, false)).toEqual({ ok: true });
      const sessions = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM session WHERE user_id = ${flow}`);
      expect(sessions.rows[0].n).toBe(0);
      expect((await listTeam(tx)).find((m) => m.id === flow)?.banned).toBe(true);
      expect(await setActiveInTx(tx, actor, flow, true)).toEqual({ ok: true });
      expect((await listTeam(tx)).find((m) => m.id === flow)?.banned).toBe(false);
    });
  });
});

describe("numéros bloqués", () => {
  it("bloque (même un numéro inconnu), refuse le doublon, débloque avec motif, signale les suspects", async () => {
    await inRollback(async (tx) => {
      const actor = await addUser(tx, "admin");
      const phone = `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
      expect(await blockNumberInTx(tx, actor, phone, "Faux numéro répété")).toEqual({ ok: true });
      expect(await blockNumberInTx(tx, actor, phone, "encore")).toMatchObject({ ok: false });
      const blocked = (await listBlockedNumbers(tx)).find((b) => b.phoneE164 === phone);
      expect(blocked).toMatchObject({ reason: "Faux numéro répété" });
      expect(await unblockNumberInTx(tx, actor, blocked!.id, "Client rappelé")).toEqual({ ok: true });
      expect((await listBlockedNumbers(tx)).some((b) => b.phoneE164 === phone)).toBe(false);
      expect(await unblockNumberInTx(tx, actor, blocked!.id, "x")).toMatchObject({ ok: false });
      const audit = await tx.execute<{ action: string }>(sql`SELECT action FROM audit_log WHERE entity_id = ${blocked!.id} ORDER BY created_at`);
      expect(audit.rows.map((r) => r.action)).toEqual(["customer.block", "customer.unblock"]);
    });
  });

  it("signale un numéro à partir de N réservations expirées, pas avant", async () => {
    await inRollback(async (tx) => {
      const phone = `+22901${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
      const [c] = (await tx.execute<{ id: string }>(sql`INSERT INTO customers (phone_e164) VALUES (${phone}) RETURNING id`)).rows;
      for (let i = 0; i < 2; i++) {
        await tx.execute(sql`INSERT INTO orders (reference, tracking_token, customer_id, device_id, first_name, last_name, status, interrupted_reason, interrupted_at, reserved_at, expires_at, total_fcfa, subtotal_fcfa, discount_fcfa)
          VALUES (${"MBZ-T" + randomUUID().slice(0, 6).toUpperCase()}, ${randomUUID() + randomUUID()}, ${c.id}, ${randomUUID()}, 'A', 'B', 'interrupted', 'expired', now(), now() - interval '13 hours', now() - interval '1 hour', 1000, 1000, 0)`);
      }
      expect((await listSuspectNumbers(tx, 3)).some((s) => s.phoneE164 === phone)).toBe(false);
      expect((await listSuspectNumbers(tx, 2)).find((s) => s.phoneE164 === phone)).toMatchObject({ expired: 2 });
    });
  });
});
