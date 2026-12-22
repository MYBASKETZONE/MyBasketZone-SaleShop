/** Rapport hebdomadaire et listes de Paramètres, contre la base Neon de .env.local, dans des transactions ANNULÉES. */
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { updateListInTx } from "@/db/queries/settings";
import { getReportEmails, listReportSends, loadWeeklyData, recordReportSend, weeklyAlreadySent } from "@/db/queries/weekly-report";
import { addReportEmail, removeReportEmail } from "@/lib/rules/settings-lists";
import { resolveWeek } from "@/lib/rules/stats";

class Rollback extends Error {}
async function inRollback(fn: (tx: TxClient, actorId: string) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      const [u] = (await tx.execute<{ id: string }>(sql`SELECT id FROM "user" LIMIT 1`)).rows;
      await fn(tx, u.id);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

describe("rapport hebdomadaire", () => {
  it("charge les chiffres d'une semaine sans erreur", async () => {
    await inRollback(async (tx) => {
      const week = resolveWeek("2026-12-14", new Date("2026-12-21T19:00:00Z"));
      if (!week.ok) throw new Error("semaine");
      const data = await loadWeeklyData(tx, week.period);
      expect(data.report.days).toHaveLength(7);
      expect(data.orders.interrupted).toBeGreaterThanOrEqual(0);
    });
  });

  it("un envoi réussi verrouille la semaine, un échec non ; un test ne verrouille pas ; ajout seul", async () => {
    await inRollback(async (tx, actorId) => {
      const week = "2031-03-03"; // lundi sans rapport existant
      expect(await weeklyAlreadySent(tx, week)).toBe(false);
      await recordReportSend(tx, { weekStart: week, kind: "weekly", status: "failed", recipients: 2, error: "connexion refusée", triggeredBy: null });
      await recordReportSend(tx, { weekStart: week, kind: "test", status: "sent", recipients: 2, triggeredBy: actorId });
      expect(await weeklyAlreadySent(tx, week)).toBe(false);
      await recordReportSend(tx, { weekStart: week, kind: "weekly", status: "sent", recipients: 2, snapshot: { revenueFcfa: 1000 } });
      expect(await weeklyAlreadySent(tx, week)).toBe(true);
      const rows = (await listReportSends(tx, 50)).filter((r) => r.weekStart === week);
      expect(rows).toHaveLength(3);
      await tx.execute(sql`SAVEPOINT s1`);
      await expect(recordReportSend(tx, { weekStart: week, kind: "weekly", status: "sent", recipients: 1 })).rejects.toThrow();
      await tx.execute(sql`ROLLBACK TO SAVEPOINT s1`);
      await tx.execute(sql`SAVEPOINT s2`);
      await expect(tx.execute(sql`DELETE FROM report_sends WHERE week_start = ${week}::date`)).rejects.toThrow();
      await tx.execute(sql`ROLLBACK TO SAVEPOINT s2`);
    });
  });
});

describe("listes de Paramètres", () => {
  it("ajoute puis retire une adresse, garde la dernière", async () => {
    await inRollback(async (tx, actorId) => {
      await tx.execute(sql`UPDATE settings SET report_emails = '{}' WHERE id = 1`);
      const added = await updateListInTx(tx, actorId, "reportEmails", (l) => addReportEmail(l, "Test@Exemple.com"));
      expect(added).toEqual({ ok: true, value: ["test@exemple.com"] });
      expect(await getReportEmails(tx)).toEqual(["test@exemple.com"]);
      expect(await updateListInTx(tx, actorId, "reportEmails", (l) => removeReportEmail(l, "test@exemple.com"))).toMatchObject({ ok: false });
      const second = await updateListInTx(tx, actorId, "reportEmails", (l) => addReportEmail(l, "b@exemple.com"));
      expect(second).toMatchObject({ ok: true });
    });
  });
});
