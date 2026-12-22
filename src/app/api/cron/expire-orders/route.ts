import { NextResponse } from "next/server";

import { withTransaction } from "@/db/client";
import { interruptExpiredOrders } from "@/db/queries/orders-expiry";
import { isAuthorizedCron } from "@/lib/cron-auth";

/**
 * Cron horaire (cron-job.org, de 8 h à 23 h, heure du Bénin) : enregistre le statut « Interrompue » des commandes
 * dont la réservation a expiré. Le stock n'attend pas ce passage (règle 4) : il ne sert qu'aux statistiques,
 * au signalement des numéros suspects et au retour des codes promo.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const ids = await withTransaction((tx) => interruptExpiredOrders(tx));
  return NextResponse.json({ interrupted: ids.length });
}
