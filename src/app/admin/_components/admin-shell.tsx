import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { requireStaff } from "@/lib/staff-session";

import { ShellFrame, type Theme } from "./shell-frame";

function initialsOf(name: string): string {
  const letters = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]);
  return (letters.join("") || "?").toUpperCase();
}

/**
 * Lit la session et les préférences (cookies) puis rend la coque. Doit être placé derrière un
 * <Suspense> : c'est une lecture à la requête (Cache Components). Sans session valide, redirige
 * vers la connexion.
 */
export async function AdminShell({ children }: { children: ReactNode }) {
  const { user, role } = await requireStaff();
  const jar = await cookies();
  const theme: Theme = jar.get("mbz-theme")?.value === "ink" ? "ink" : "paper";
  const collapsed = jar.get("mbz-side")?.value === "collapsed";

  return (
    <ShellFrame role={role} userName={user.name} initials={initialsOf(user.name)} initialTheme={theme} initialCollapsed={collapsed}>
      {children}
    </ShellFrame>
  );
}

/** Affiché pendant la lecture de la session : même emprise que la coque, sans données. */
export function ShellSkeleton() {
  return (
    <div className="root t-paper shell shell-skel" aria-busy="true">
      <div className="side only-d" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="skel" style={{ height: 40, marginBottom: 4 }} />
        ))}
      </div>
      <div className="content">
        <div className="skel" style={{ height: 34, width: 260 }} aria-hidden="true" />
      </div>
    </div>
  );
}
