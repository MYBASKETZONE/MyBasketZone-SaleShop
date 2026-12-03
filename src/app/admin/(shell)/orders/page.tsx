import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { getExchangeOptions, getOrderDetail, listOrders } from "@/db/queries/orders-admin";
import { getShopInfo } from "@/db/queries/shop";
import { canExchangeStatus } from "@/lib/rules/exchange";
import { can } from "@/lib/rules/permissions";
import { requireNavAccess } from "@/lib/staff-session";

import { OrdersView } from "./orders-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Commandes" };

/** Heure du serveur, lue hors du rendu : sert de première valeur au minuteur côté navigateur. */
const serverClock = () => Date.now();

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireNavAccess("orders");
  const params = await searchParams;
  const selectedId = typeof params.c === "string" ? params.c : null;
  const db = getDb();
  const canExchange = can(session.role, "orders.exchange");
  const [orders, detail, shop] = await Promise.all([listOrders(db), selectedId ? getOrderDetail(db, selectedId) : null, getShopInfo()]);
  // Les modèles proposables ne servent qu'au panneau d'échange d'une commande payée.
  const exchangeOptions = canExchange && detail && canExchangeStatus(detail.status) ? await getExchangeOptions() : [];
  return (
    <OrdersView
      orders={orders}
      detail={detail}
      selectedId={selectedId}
      serverNow={serverClock()}
      canProcess={can(session.role, "orders.process")}
      canCancel={can(session.role, "orders.cancel")}
      canExchange={canExchange}
      exchangeOptions={exchangeOptions}
      canSeeCost={can(session.role, "products.manage")}
      reservationHours={shop.reservationHours}
      paymentInstructions={shop.paymentInstructions}
    />
  );
}
