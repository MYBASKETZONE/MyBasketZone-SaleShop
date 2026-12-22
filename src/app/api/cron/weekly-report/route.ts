import { NextResponse } from "next/server";

import { isAuthorizedCron } from "@/lib/cron-auth";
import { sendWeeklyReport } from "@/lib/weekly-report";

/**
 * Cron du dimanche (cron-job.org, dimanche 20 h, fuseau Africa/Porto-Novo) : envoie le rapport de la semaine par e-mail.
 * Sûr à rappeler : une semaine déjà envoyée n'est pas renvoyée. Réponse 502 en cas d'échec d'envoi, pour que cron-job.org
 * le signale (et on peut programmer un second passage à 21 h).
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const origin = process.env.BETTER_AUTH_URL ?? new URL(request.url).origin;
  const outcome = await sendWeeklyReport({ kind: "weekly", baseUrl: origin });
  return NextResponse.json(outcome, { status: outcome.status === "failed" ? 502 : 200 });
}
