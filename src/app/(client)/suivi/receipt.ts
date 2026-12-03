"use server";

import { revalidatePath } from "next/cache";

import { confirmReceipt } from "@/db/queries/order-delivery";
import { TRACKING_TOKEN } from "@/db/queries/tracking";

export async function confirmReceiptAction(token: string): Promise<void> {
  if (!TRACKING_TOKEN.test(token)) return;
  await confirmReceipt(token);
  revalidatePath(`/suivi/${token}`);
}
