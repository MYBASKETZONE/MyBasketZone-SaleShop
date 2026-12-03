import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getShopInfo } from "@/db/queries/shop";
import { getTrackedOrder } from "@/db/queries/tracking";

import { ConfirmationView } from "./confirmation-view";

export const metadata: Metadata = { title: "Commande réservée", robots: { index: false } };

async function Confirmation({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [order, shop] = await Promise.all([getTrackedOrder(token), getShopInfo()]);
  if (!order) notFound();
  return <ConfirmationView order={order} token={token} shopWhatsappE164={shop.whatsappE164} now={new Date()} />;
}

export default function ConfirmationPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="wrap" style={{ paddingTop: 22, paddingBottom: 40, display: "flex", flexDirection: "column", gap: 16, maxWidth: 720 }}>
      <Suspense fallback={<div className="skel" style={{ height: 420 }} aria-hidden="true" />}>
        <Confirmation params={params} />
      </Suspense>
    </div>
  );
}
