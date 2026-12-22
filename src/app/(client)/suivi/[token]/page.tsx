import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getDb } from "@/db/client";
import { getReviewForOrder } from "@/db/queries/reviews";
import { getShopInfo } from "@/db/queries/shop";
import { getTrackedOrder } from "@/db/queries/tracking";

import { TrackingView } from "./tracking-view";

export const metadata: Metadata = { title: "Suivi de commande", robots: { index: false, follow: false } };

type Params = Promise<{ token: string }>;

async function Tracking({ params }: { params: Params }) {
  const { token } = await params;
  const [order, shop] = await Promise.all([getTrackedOrder(token), getShopInfo()]);
  if (!order) notFound();
  const review = order.status === "delivered" ? await getReviewForOrder(getDb(), order.id) : null;
  return <TrackingView order={order} token={token} shopWhatsappE164={shop.whatsappE164} now={new Date()} review={review} />;
}

export default function TrackingPage({ params }: { params: Params }) {
  return (
    <div className="wrap" style={{ paddingTop: 22, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 16, maxWidth: 720 }}>
      <Suspense fallback={<div className="skel" style={{ height: 520 }} aria-hidden="true" />}>
        <Tracking params={params} />
      </Suspense>
      <Link href="/catalogue" className="ulink" style={{ alignSelf: "center" }}>Retour au catalogue</Link>
    </div>
  );
}
