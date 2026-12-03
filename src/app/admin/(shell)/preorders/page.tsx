import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { getArrivalLines } from "@/db/queries/preorder-arrival";
import { getBuyList, getCampaignDetail, listCampaignModels, listCampaigns } from "@/db/queries/preorders";
import { listBrandsAndCategories } from "@/db/queries/products";
import { can } from "@/lib/rules/permissions";
import { requireNavAccess } from "@/lib/staff-session";

import { PreordersView } from "./preorders-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Précommandes" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireNavAccess("preorders");
  const params = await searchParams;
  const canManage = can(session.role, "preorders.manage");
  const db = getDb();
  const now = new Date();
  const campaignId = typeof params.c === "string" ? params.c : null;
  const wizard = canManage && params.nouvelle === "1";

  const [campaigns, detail, buyList, arrival, models, refs] = await Promise.all([
    listCampaigns(db, now),
    campaignId ? getCampaignDetail(db, campaignId, now) : null,
    campaignId ? getBuyList(db, campaignId) : null,
    campaignId ? getArrivalLines(db, campaignId) : [],
    wizard ? listCampaignModels(db) : [],
    wizard ? listBrandsAndCategories(db) : { brands: [], categories: [] },
  ]);

  return (
    <PreordersView
      campaigns={campaigns}
      detail={detail}
      buyList={buyList}
      arrival={arrival}
      canReceive={can(session.role, "preorders.receive")}
      selectedId={campaignId}
      wizard={wizard}
      canManage={canManage}
      models={models}
      brands={refs.brands.map((b) => ({ id: b.id, name: b.name }))}
      categories={refs.categories.map((c) => ({ id: c.id, name: c.name }))}
    />
  );
}
