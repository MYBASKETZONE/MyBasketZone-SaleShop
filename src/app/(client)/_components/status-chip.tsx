import { STATUS_LABEL, type StoredStatus } from "@/lib/rules/order-status";

import { IconCheck, IconClock, IconClose } from "./icons";

const STYLE: Record<StoredStatus, { bg: string; fg: string }> = {
  pending_payment: { bg: "var(--st-wait-bg)", fg: "var(--st-wait-fg)" },
  paid: { bg: "var(--st-success-bg)", fg: "var(--st-success-fg)" },
  ordered_from_supplier: { bg: "var(--st-success-bg)", fg: "var(--st-success-fg)" },
  arrived: { bg: "var(--st-success-bg)", fg: "var(--st-success-fg)" },
  handed_to_courier: { bg: "var(--st-success-bg)", fg: "var(--st-success-fg)" },
  delivered: { bg: "var(--st-success-bg)", fg: "var(--st-success-fg)" },
  interrupted: { bg: "var(--st-stop-bg)", fg: "var(--st-stop-fg)" },
  cancelled: { bg: "var(--st-cancel-bg)", fg: "var(--st-cancel-fg)" },
};

/** Pastille de statut (couleurs de la maquette : en attente, réussie, interrompue, annulée). */
export function StatusChip({ status }: { status: StoredStatus }) {
  const { bg, fg } = STYLE[status];
  const icon =
    status === "pending_payment" ? <IconClock size={15} /> : status === "interrupted" || status === "cancelled" ? <IconClose size={15} /> : <IconCheck size={15} />;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 999, background: bg, color: fg, font: "700 13.5px var(--font-body)" }}>
      {icon}
      {STATUS_LABEL[status]}
    </span>
  );
}
