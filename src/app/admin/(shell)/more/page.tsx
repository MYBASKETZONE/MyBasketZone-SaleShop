import type { Metadata } from "next";
import Link from "next/link";

import { moreGroups } from "@/lib/rules/admin-nav";
import { roleLabels } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";

import { Icon } from "../../_components/icons";
import { MoreLogout, MoreProfile } from "../../_components/more-profile";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Plus" };

/** Écran mobile « Plus » : les entrées de menu permises au rôle et absentes de la tab bar. */
export default async function Page() {
  const { user, role } = await requireStaff();
  const groups = moreGroups(role);
  const initials = (user.name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("") || "?").toUpperCase();

  return (
    <>
      <MoreProfile initials={initials} name={user.name} roleLabel={roleLabels[role]} />
      {groups.map((group) => (
        <section key={group.section} aria-label={group.label} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="ov" style={{ fontSize: 10, padding: "0 4px" }}>{group.label}</span>
          <div className="card" style={{ padding: "0 14px" }}>
            {group.items.map((item) => (
              <Link key={item.key} className="sec-row" href={item.href}>
                <span className="ic-b"><Icon name={item.icon} small /></span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                  <span>{item.label}</span>
                  {item.subtitle && <span className="faint" style={{ fontSize: 12 }}>{item.subtitle}</span>}
                </span>
                <span style={{ color: "var(--ink-3)", display: "inline-flex" }}><Icon name="chevron" small /></span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <MoreLogout />
    </>
  );
}
