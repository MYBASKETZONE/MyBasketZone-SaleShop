"use server";

import { revalidatePath } from "next/cache";

import { can } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";
import { sendWeeklyReport } from "@/lib/weekly-report";

export type TestReportResult = { ok: true; message: string } | { ok: false; message: string };

/** « Envoyer un test » : envoie le rapport de la semaine en cours, marqué [Test], aux adresses de Paramètres. Droit `reports.view`. */
export async function sendTestReportAction(): Promise<TestReportResult> {
  const session = await requireStaff();
  if (!can(session.role, "reports.view")) return { ok: false, message: "Vous n’avez pas le droit d’envoyer ce rapport." };
  const outcome = await sendWeeklyReport({ kind: "test", triggeredBy: session.user.id, baseUrl: process.env.BETTER_AUTH_URL });
  revalidatePath("/admin/reports");
  switch (outcome.status) {
    case "sent":
      return { ok: true, message: `E-mail de test envoyé à ${outcome.recipients} adresse${outcome.recipients > 1 ? "s" : ""}.` };
    case "no_recipients":
      return { ok: false, message: "Aucun destinataire : ajoutez une adresse dans Paramètres › E-mail du rapport." };
    case "failed":
      return { ok: false, message: `L’envoi a échoué : ${outcome.message}` };
    default:
      return { ok: false, message: "Envoi impossible." };
  }
}
