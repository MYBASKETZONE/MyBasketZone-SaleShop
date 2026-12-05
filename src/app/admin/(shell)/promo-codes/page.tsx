import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { listCampaignModels } from "@/db/queries/preorders";
import { listPromoCodes, listPromoUses } from "@/db/queries/promo";
import { requireNavAccess } from "@/lib/staff-session";

import { PromoCodesView } from "./promo-codes-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Codes promo" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireNavAccess("promoCodes"); // Administrateur ; chaque action revérifie le droit
  const params = await searchParams;
  const db = getDb();
  const codes = await listPromoCodes(db, new Date());
  const selected = codes.find((c) => c.id === params.c) ?? null;
  const creating = params.nouveau === "1";
  const [uses, models] = await Promise.all([selected ? listPromoUses(db, selected.id) : [], creating ? listCampaignModels(db) : []]);
  return <PromoCodesView codes={codes} selected={selected} uses={uses} creating={creating} models={models} />;
}
